// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { EDITOR_FILE_LIMITS, EditorFileError } from "./library/editorFile";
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
      })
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

describe("editorFiles.url and remove", () => {
  it("gives the URL only to the owner, and the owner can delete the file", async () => {
    const { t, user, other } = setup();
    const storageId = await storeFile(t, "image/png");
    await user.mutation(api.editorFiles.register, { storageId });

    expect(await user.query(api.editorFiles.url, { storageId })).toEqual(expect.any(String));
    expect(await other.query(api.editorFiles.url, { storageId })).toBeNull();
    expect(await user.query(api.editorFiles.url, { storageId: "not-an-id" })).toBeNull();

    await other.mutation(api.editorFiles.remove, { storageId });
    expect(await fileCount(t)).toBe(1);
    await user.mutation(api.editorFiles.remove, { storageId });
    expect(await fileCount(t)).toBe(0);
    expect(await user.query(api.editorFiles.usage, {})).toMatchObject({ bytes: 0 });
  });
});
