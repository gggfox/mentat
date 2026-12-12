// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ErrorMessage, Role } from "./lib";
import { DocumentStatus } from "./library/document";
import { MEDIA_CONFIG, mediaQueueFullError } from "./library/media";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const ADMIN = "admin-user";
const OTHER_ADMIN = "other-admin-user";
const MEMBER = "member-user";

async function setup() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    await ctx.db.insert("userRoles", { userId: ADMIN, role: Role.Admin });
    await ctx.db.insert("userRoles", { userId: OTHER_ADMIN, role: Role.Admin });
  });
  return {
    t,
    admin: t.withIdentity({ subject: ADMIN }),
    otherAdmin: t.withIdentity({ subject: OTHER_ADMIN }),
    member: t.withIdentity({ subject: MEMBER }),
  };
}

// Fake timers stop the scheduled extraction action, so no test reads the network.
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("documents.save", () => {
  it("saves a pending Document with the clean link and the note", async () => {
    const { t, admin } = await setup();

    const result = await admin.mutation(api.documents.save, {
      url: "https://example.com/post?utm_source=x",
      note: "  read later  ",
    });

    expect(result.duplicate).toBe(false);
    const document = await t.run((ctx) => ctx.db.get(result.documentId));
    expect(document).toMatchObject({
      userId: ADMIN,
      url: "https://example.com/post?utm_source=x",
      cleanUrl: "https://example.com/post",
      note: "read later",
      kind: "webPage",
      status: DocumentStatus.Pending,
    });
  });

  it("schedules the extraction", async () => {
    const { t, admin } = await setup();

    await admin.mutation(api.documents.save, { url: "https://example.com/a" });

    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.map((job) => job.name)).toEqual(["documentsExtract:extract"]);
  });

  it("makes no new Document for a duplicate link", async () => {
    const { t, admin } = await setup();
    const first = await admin.mutation(api.documents.save, {
      url: "https://example.com/a",
    });

    const second = await admin.mutation(api.documents.save, {
      url: "https://example.com/a/?utm_campaign=news#comments",
    });

    expect(second).toEqual({ documentId: first.documentId, duplicate: true });
    const count = await t.run(async (ctx) => (await ctx.db.query("documents").collect()).length);
    expect(count).toBe(1);
  });

  it("lets two users save the same link", async () => {
    const { admin, otherAdmin } = await setup();
    await admin.mutation(api.documents.save, { url: "https://example.com/a" });

    const result = await otherAdmin.mutation(api.documents.save, {
      url: "https://example.com/a",
    });

    expect(result.duplicate).toBe(false);
  });

  it("saves a YouTube link as a youtube Document with one clean link for all forms", async () => {
    const { t, admin } = await setup();

    const first = await admin.mutation(api.documents.save, {
      url: "https://youtu.be/jNQXAC9IVRw?si=abc",
    });
    const second = await admin.mutation(api.documents.save, {
      url: "https://www.youtube.com/shorts/jNQXAC9IVRw",
    });

    expect(second).toEqual({ documentId: first.documentId, duplicate: true });
    const document = await t.run((ctx) => ctx.db.get(first.documentId));
    expect(document).toMatchObject({
      kind: "youtube",
      cleanUrl: "https://www.youtube.com/watch?v=jNQXAC9IVRw",
    });
  });

  it("needs a note for a LinkedIn link, which the worker does not serve", async () => {
    const { admin } = await setup();

    await expect(admin.mutation(api.documents.save, { url: "https://www.linkedin.com/posts/x" })).rejects.toThrow(
      ErrorMessage.NoteRequired,
    );
    await expect(
      admin.mutation(api.documents.save, {
        url: "https://www.linkedin.com/posts/x",
        note: "   ",
      }),
    ).rejects.toThrow(ErrorMessage.NoteRequired);
  });

  it("queues a media job for a TikTok link without a note", async () => {
    const { t, admin } = await setup();

    const result = await admin.mutation(api.documents.save, { url: "https://www.tiktok.com/@a/video/1" });

    const jobs = await t.run((ctx) => ctx.db.query("mediaJobs").collect());
    expect(jobs).toMatchObject([{ documentId: result.documentId, status: "queued" }]);
    const [listed] = await admin.query(api.documents.list, {});
    expect(listed?.mediaJob).toMatchObject({ status: "queued" });
  });

  it("saves an audio link with the audio kind and queues a media job", async () => {
    const { t, admin } = await setup();

    const result = await admin.mutation(api.documents.save, { url: "https://example.com/episode.mp3" });

    const document = await t.run((ctx) => ctx.db.get(result.documentId));
    expect(document).toMatchObject({ kind: "audio", status: DocumentStatus.Pending });
    expect(await t.run((ctx) => ctx.db.query("mediaJobs").collect())).toHaveLength(1);
  });

  it("does not queue a media job for a LinkedIn link", async () => {
    const { t, admin } = await setup();

    await admin.mutation(api.documents.save, { url: "https://www.linkedin.com/posts/x", note: "hiring post" });

    expect(await t.run((ctx) => ctx.db.query("mediaJobs").collect())).toHaveLength(0);
  });

  it("fails the Document when the user has too many active jobs, and retry queues a new job", async () => {
    const { t, admin } = await setup();
    for (let i = 0; i < MEDIA_CONFIG.maxActiveJobsPerUser; i++) {
      await admin.mutation(api.documents.save, { url: `https://example.com/${i}.mp3` });
    }

    const over = await admin.mutation(api.documents.save, { url: "https://example.com/over.mp3" });

    expect(await t.run((ctx) => ctx.db.get(over.documentId))).toMatchObject({
      status: DocumentStatus.Failed,
      error: mediaQueueFullError(),
    });
    await t.run(async (ctx) => {
      for (const job of await ctx.db.query("mediaJobs").collect()) await ctx.db.delete(job._id);
    });
    await admin.mutation(api.documents.retry, { id: over.documentId });
    expect(await t.run((ctx) => ctx.db.get(over.documentId))).toMatchObject({ status: DocumentStatus.Pending });
    expect(await t.run((ctx) => ctx.db.query("mediaJobs").collect())).toMatchObject([
      { documentId: over.documentId, status: "queued" },
    ]);
  });

  it("queues a new job when the user retries a failed media Document", async () => {
    const { t, admin } = await setup();
    const { documentId } = await admin.mutation(api.documents.save, { url: "https://example.com/episode.mp3" });
    await t.run(async (ctx) => {
      const [job] = await ctx.db.query("mediaJobs").collect();
      if (!job) throw new Error("no job");
      await ctx.db.patch(job._id, { status: "failed", error: "HTTP 403" });
      await ctx.db.patch(documentId, { status: DocumentStatus.Failed, error: "HTTP 403" });
    });

    await admin.mutation(api.documents.retry, { id: documentId });

    const jobs = await t.run((ctx) => ctx.db.query("mediaJobs").collect());
    expect(jobs).toMatchObject([{ documentId, status: "queued", attempt: 0 }]);
    expect(await t.run((ctx) => ctx.db.get(documentId))).toMatchObject({ status: DocumentStatus.Pending });
  });

  it("saves a blocked platform link with the blockedLink kind and lists the platform", async () => {
    const { t, admin } = await setup();

    const result = await admin.mutation(api.documents.save, {
      url: "https://www.instagram.com/p/abc/?igshid=1",
      note: "recipe idea",
    });

    const document = await t.run((ctx) => ctx.db.get(result.documentId));
    expect(document).toMatchObject({ kind: "blockedLink", note: "recipe idea" });
    const [listed] = await admin.query(api.documents.list, {});
    expect(listed.platform).toBe("instagram");
  });

  it("gives the kind and the note to the extraction", async () => {
    const { t, admin } = await setup();
    const result = await admin.mutation(api.documents.save, {
      url: "https://www.linkedin.com/posts/x",
      note: "hiring post",
    });

    const job = await t.query(internal.documents.getForExtraction, {
      documentId: result.documentId,
    });

    expect(job).toMatchObject({ kind: "blockedLink", note: "hiring post" });
  });

  it("refuses a text that is not a web link", async () => {
    const { admin } = await setup();

    await expect(admin.mutation(api.documents.save, { url: "ftp://example.com" })).rejects.toThrow(
      ErrorMessage.InvalidLink,
    );
  });

  it("refuses a member", async () => {
    const { member } = await setup();

    await expect(member.mutation(api.documents.save, { url: "https://example.com/a" })).rejects.toThrow(
      ErrorMessage.NotAuthorized,
    );
  });

  it("refuses a user who is not signed in", async () => {
    const { t } = await setup();

    await expect(t.mutation(api.documents.save, { url: "https://example.com/a" })).rejects.toThrow(
      ErrorMessage.NotAuthenticated,
    );
  });
});

describe("documents.list", () => {
  it("shows only the Documents of the current user, the newest first", async () => {
    const { admin, otherAdmin } = await setup();
    await admin.mutation(api.documents.save, { url: "https://example.com/1" });
    vi.advanceTimersByTime(1);
    await admin.mutation(api.documents.save, { url: "https://example.com/2" });
    await otherAdmin.mutation(api.documents.save, {
      url: "https://example.com/other",
    });

    const documents = await admin.query(api.documents.list, {});

    expect(documents.map((document) => document.url)).toEqual(["https://example.com/2", "https://example.com/1"]);
  });

  it("refuses a member", async () => {
    const { member } = await setup();

    await expect(member.query(api.documents.list, {})).rejects.toThrow(ErrorMessage.NotAuthorized);
  });
});

async function saveDocument(admin: Awaited<ReturnType<typeof setup>>["admin"]): Promise<Id<"documents">> {
  const { documentId } = await admin.mutation(api.documents.save, {
    url: "https://example.com/a",
  });
  return documentId;
}

describe("extraction results", () => {
  it("records the title and text file, and schedules the indexing", async () => {
    const { t, admin } = await setup();
    const documentId = await saveDocument(admin);
    const textFileId = await t.run((ctx) => ctx.storage.store(new Blob(["The text"])));

    await t.mutation(internal.documents.finishExtraction, {
      documentId,
      title: "A title",
      textFileId,
    });

    const document = await t.run((ctx) => ctx.db.get(documentId));
    expect(document).toMatchObject({
      status: DocumentStatus.Pending,
      title: "A title",
      textFileId,
    });
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.map((job) => job.name)).toContain("documentsIndex:index");
  });

  it("deletes the new text file when the Document was deleted", async () => {
    const { t, admin } = await setup();
    const documentId = await saveDocument(admin);
    await admin.mutation(api.documents.remove, { id: documentId });
    const textFileId = await t.run((ctx) => ctx.storage.store(new Blob(["The text"])));

    await t.mutation(internal.documents.finishExtraction, {
      documentId,
      title: "A title",
      textFileId,
    });

    const file = await t.run((ctx) => ctx.storage.get(textFileId));
    expect(file).toBeNull();
  });

  it("records the cause of a failure", async () => {
    const { t, admin } = await setup();
    const documentId = await saveDocument(admin);

    await t.mutation(internal.documents.failExtraction, {
      documentId,
      error: "The site sent HTTP status 404.",
    });

    const [document] = await admin.query(api.documents.list, {});
    expect(document).toMatchObject({
      status: DocumentStatus.Failed,
      error: "The site sent HTTP status 404.",
    });
  });
});

describe("documents.retry", () => {
  it("sets a failed Document back to pending and schedules the extraction", async () => {
    const { t, admin } = await setup();
    const documentId = await saveDocument(admin);
    await t.mutation(internal.documents.failExtraction, {
      documentId,
      error: "Timeout",
    });

    await admin.mutation(api.documents.retry, { id: documentId });

    const document = await t.run((ctx) => ctx.db.get(documentId));
    expect(document?.status).toBe(DocumentStatus.Pending);
    expect(document?.error).toBeUndefined();
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs).toHaveLength(2);
  });

  it("refuses a Document that did not fail", async () => {
    const { admin } = await setup();
    const documentId = await saveDocument(admin);

    await expect(admin.mutation(api.documents.retry, { id: documentId })).rejects.toThrow(
      ErrorMessage.DocumentNotFailed,
    );
  });
});

describe("documents.remove", () => {
  it("deletes the Document and its text file", async () => {
    const { t, admin } = await setup();
    const documentId = await saveDocument(admin);
    const textFileId = await t.run((ctx) => ctx.storage.store(new Blob(["The text"])));
    await t.mutation(internal.documents.finishExtraction, {
      documentId,
      title: "A title",
      textFileId,
    });

    await admin.mutation(api.documents.remove, { id: documentId });

    const document = await t.run((ctx) => ctx.db.get(documentId));
    const file = await t.run((ctx) => ctx.storage.get(textFileId));
    expect(document).toBeNull();
    expect(file).toBeNull();
  });

  it("refuses the Document of another user", async () => {
    const { admin, otherAdmin } = await setup();
    const documentId = await saveDocument(admin);

    await expect(otherAdmin.mutation(api.documents.remove, { id: documentId })).rejects.toThrow(
      ErrorMessage.DocumentNotFound,
    );
  });
});

async function insertDocument(
  t: Awaited<ReturnType<typeof setup>>["t"],
  fields: { status: "ready" | "pending" | "failed"; kind: "webPage" | "youtube"; text?: string },
) {
  return await t.run(async (ctx) => {
    const textFileId = await ctx.storage.store(new Blob([fields.text ?? "old text"]));
    const documentId = await ctx.db.insert("documents", {
      userId: ADMIN,
      url: "https://example.com/post",
      cleanUrl: "https://example.com/post",
      kind: fields.kind,
      status: fields.status,
      textFileId,
    });
    return { documentId, textFileId };
  });
}

describe("documents.refresh", () => {
  it("schedules the refresh action for a ready web page Document", async () => {
    const { t, admin } = await setup();
    const { documentId } = await insertDocument(t, { status: "ready", kind: "webPage" });

    await admin.mutation(api.documents.refresh, { id: documentId });

    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.map((job) => job.name)).toEqual(["documentsRefresh:refresh"]);
  });

  it.each([
    ["pending", "webPage"],
    ["failed", "webPage"],
    ["ready", "youtube"],
  ] as const)("rejects a %s %s Document", async (status, kind) => {
    const { t, admin } = await setup();
    const { documentId } = await insertDocument(t, { status, kind });

    await expect(admin.mutation(api.documents.refresh, { id: documentId })).rejects.toThrow(
      ErrorMessage.DocumentNotRefreshable,
    );
  });

  it("rejects the Document of another admin", async () => {
    const { t, otherAdmin } = await setup();
    const { documentId } = await insertDocument(t, { status: "ready", kind: "webPage" });

    await expect(otherAdmin.mutation(api.documents.refresh, { id: documentId })).rejects.toThrow(
      ErrorMessage.DocumentNotFound,
    );
  });
});

describe("documents.applyRefresh", () => {
  it("sets the new text, sets the Document pending, and schedules the indexing", async () => {
    const { t } = await setup();
    const { documentId, textFileId } = await insertDocument(t, { status: "ready", kind: "webPage" });
    const newFileId = await t.run((ctx) => ctx.storage.store(new Blob(["new text"])));

    await t.mutation(internal.documents.applyRefresh, {
      documentId,
      oldTextFileId: textFileId,
      title: "New title",
      textFileId: newFileId,
    });

    const document = await t.run((ctx) => ctx.db.get(documentId));
    expect(document).toMatchObject({ status: DocumentStatus.Pending, title: "New title", textFileId: newFileId });
    expect(await t.run((ctx) => ctx.storage.get(textFileId))).toBeNull();
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.map((job) => job.name)).toEqual(["documentsIndex:index"]);
  });

  it("deletes the new file when the text file changed during the fetch", async () => {
    const { t } = await setup();
    const { documentId, textFileId } = await insertDocument(t, { status: "ready", kind: "webPage" });
    const otherFileId = await t.run((ctx) => ctx.storage.store(new Blob(["other"])));
    const newFileId = await t.run((ctx) => ctx.storage.store(new Blob(["new text"])));

    await t.mutation(internal.documents.applyRefresh, {
      documentId,
      oldTextFileId: otherFileId,
      title: "New title",
      textFileId: newFileId,
    });

    const document = await t.run((ctx) => ctx.db.get(documentId));
    expect(document).toMatchObject({ status: DocumentStatus.Ready, textFileId });
    expect(await t.run((ctx) => ctx.storage.get(newFileId))).toBeNull();
  });
});
