// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { DocumentKind, DocumentStatus } from "./library/document";
import {
  EDITOR_FILE_CLEANUP,
  EDITOR_FILE_LIMITS,
  EditorFileError,
  mentatFileIds,
  mentatFileLink,
} from "./library/editorFile";
import { FactType } from "./review/fact";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const USER = "user-a";
const OTHER = "user-b";

function setup() {
  const t = convexTest(schema, modules);
  return { t, user: t.withIdentity({ subject: USER }), other: t.withIdentity({ subject: OTHER }) };
}

type T = ReturnType<typeof setup>["t"];

function storeFile(t: T, type: string, body = "<svg/>"): Promise<Id<"_storage">> {
  return t.run((ctx) => ctx.storage.store(new Blob([body], { type })));
}

function fileCount(t: T): Promise<number> {
  return t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length);
}

describe("editorFiles.register", () => {
  it("records an image and returns its mentat-file link", async () => {
    const { t, user } = setup();
    const storageId = await storeFile(t, "image/svg+xml");

    const result = await user.mutation(api.editorFiles.register, { storageId });

    expect(result).toEqual({ rejected: false, src: `mentat-file:${storageId}` });
    expect(await user.query(api.editorFiles.usage, {})).toEqual({
      bytes: 6,
      limit: EDITOR_FILE_LIMITS.maxBytesPerUser,
    });
  });

  it("deletes a file that is not an image", async () => {
    const { t, user } = setup();
    const storageId = await storeFile(t, "application/pdf");

    const result = await user.mutation(api.editorFiles.register, { storageId });

    expect(result).toEqual({ rejected: true, reason: EditorFileError.NotImage });
    expect(await fileCount(t)).toBe(0);
  });

  it("deletes an image that takes the user past 50 MB", async () => {
    const { t, user, other } = setup();
    const old = await storeFile(t, "image/png");
    await t.run((ctx) =>
      ctx.db.insert("editorFiles", {
        userId: USER,
        storageId: old,
        size: EDITOR_FILE_LIMITS.maxBytesPerUser - 5,
      }),
    );
    const storageId = await storeFile(t, "image/png", "123456");

    const result = await user.mutation(api.editorFiles.register, { storageId });

    expect(result).toEqual({ rejected: true, reason: EditorFileError.LimitReached });
    expect(await t.run((ctx) => ctx.db.system.get(storageId))).toBeNull();

    const otherFile = await storeFile(t, "image/png", "123456");
    expect(await other.mutation(api.editorFiles.register, { storageId: otherFile })).toMatchObject({
      rejected: false,
    });
  });
});

describe("editorFiles.url", () => {
  it("gives the URL only to the owner", async () => {
    const { t, user, other } = setup();
    const storageId = await storeFile(t, "image/png");
    await user.mutation(api.editorFiles.register, { storageId });

    expect(await user.query(api.editorFiles.url, { storageId })).toEqual(expect.any(String));
    expect(await other.query(api.editorFiles.url, { storageId })).toBeNull();
    expect(await user.query(api.editorFiles.url, { storageId: "not-an-id" })).toBeNull();
  });
});

describe("mentatFileIds", () => {
  it("gets the storage ID of each mentat-file link", () => {
    const markdown =
      '![a](mentat-file:kg2abc) text ![excalidraw](mentat-file:kg2def "title") <mentat-file:kg2ghi> ![b](https://x.test/a.png)';

    expect(mentatFileIds(markdown)).toEqual(["kg2abc", "kg2def", "kg2ghi"]);
    expect(mentatFileIds("no links")).toEqual([]);
  });
});

describe("editorFiles.deleteUnused", () => {
  const DAY = EDITOR_FILE_CLEANUP.minAgeMs;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function upload(t: T, userId = USER): Promise<Id<"_storage">> {
    vi.setSystemTime(Date.now() + 1);
    const storageId = await storeFile(t, "image/svg+xml");
    await t.run((ctx) => ctx.db.insert("editorFiles", { userId, storageId, size: 6 }));
    return storageId;
  }

  function image(storageId: Id<"_storage">): string {
    return `![image](${mentatFileLink(storageId)})`;
  }

  function insertFact(t: T, front: string, extra: { choices?: string[]; explanation?: string } = {}) {
    return t.run((ctx) =>
      ctx.db.insert("facts", { userId: USER, type: FactType.Basic, front, back: "Back", ...extra }),
    );
  }

  function insertWritten(t: T, body: string, userId = USER) {
    return t.run((ctx) =>
      ctx.db.insert("documents", {
        userId,
        url: "written:note",
        cleanUrl: "written:note",
        kind: DocumentKind.Written,
        status: DocumentStatus.Ready,
        body,
      }),
    );
  }

  function sweep(t: T) {
    return t.mutation(internal.editorFiles.deleteUnused, {});
  }

  async function remaining(t: T): Promise<{ files: Id<"_storage">[]; rows: Id<"_storage">[] }> {
    return t.run(async (ctx) => ({
      files: (await ctx.db.system.query("_storage").collect()).map((file) => file._id),
      rows: (await ctx.db.query("editorFiles").collect()).map((row) => row.storageId),
    }));
  }

  function passDay() {
    vi.setSystemTime(Date.now() + DAY + 1);
  }

  it("deletes the old diagram SVG after an edit and keeps the new one", async () => {
    const { t } = setup();
    const oldSvg = await upload(t);
    const factId = await insertFact(t, image(oldSvg));
    const newSvg = await upload(t);
    await t.run((ctx) => ctx.db.patch(factId, { front: image(newSvg) }));
    passDay();

    expect(await sweep(t)).toEqual({ checked: 2, deleted: 1, next: false });
    expect(await remaining(t)).toEqual({ files: [newSvg], rows: [newSvg] });
  });

  it("deletes an image that the user removed from a written Document", async () => {
    const { t } = setup();
    const kept = await upload(t);
    const removed = await upload(t);
    const documentId = await insertWritten(t, `${image(kept)}\n${image(removed)}`);
    await t.run((ctx) => ctx.db.patch(documentId, { body: image(kept) }));
    passDay();

    expect(await sweep(t)).toMatchObject({ deleted: 1 });
    expect(await remaining(t)).toEqual({ files: [kept], rows: [kept] });
  });

  it("keeps images in the Choices and the Explanation of a Fact", async () => {
    const { t } = setup();
    const choice = await upload(t);
    const explanation = await upload(t);
    await insertFact(t, "Front", { choices: [image(choice)], explanation: image(explanation) });
    passDay();

    expect(await sweep(t)).toMatchObject({ checked: 2, deleted: 0 });
  });

  it("deletes the images of a deleted Fact", async () => {
    const { t } = setup();
    const storageId = await upload(t);
    const factId = await insertFact(t, image(storageId));
    passDay();
    expect(await sweep(t)).toMatchObject({ deleted: 0 });

    await t.run((ctx) => ctx.db.delete(factId));
    expect(await sweep(t)).toMatchObject({ deleted: 1 });
    expect(await remaining(t)).toEqual({ files: [], rows: [] });
  });

  it("deletes the images of a deleted written Document", async () => {
    const { t } = setup();
    const storageId = await upload(t);
    const documentId = await insertWritten(t, image(storageId));
    passDay();
    expect(await sweep(t)).toMatchObject({ deleted: 0 });

    await t.run((ctx) => ctx.db.delete(documentId));
    expect(await sweep(t)).toMatchObject({ deleted: 1 });
    expect(await remaining(t)).toEqual({ files: [], rows: [] });
  });

  it("keeps an unused file inside the 24 hour grace period", async () => {
    const { t } = setup();
    const young = await upload(t);
    vi.setSystemTime(Date.now() + DAY - 1000);

    expect(await sweep(t)).toEqual({ checked: 1, deleted: 0, next: false });
    expect(await remaining(t)).toEqual({ files: [young], rows: [young] });
  });

  it("does not keep a file that only another user links to", async () => {
    const { t } = setup();
    const storageId = await upload(t);
    await insertWritten(t, image(storageId), OTHER);
    passDay();

    expect(await sweep(t)).toMatchObject({ deleted: 1 });
  });

  it("checks at most 100 rows in each run and schedules the next run", async () => {
    const { t } = setup();
    for (let i = 0; i < EDITOR_FILE_CLEANUP.filesPerRun + 1; i++) await upload(t);
    passDay();

    expect(await sweep(t)).toEqual({ checked: 100, deleted: 100, next: true });
    expect((await remaining(t)).rows).toHaveLength(1);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await remaining(t)).toEqual({ files: [], rows: [] });
  });
});
