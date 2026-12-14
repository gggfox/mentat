// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { Role } from "./lib";
import { DocumentStatus } from "./library/document";
import { EMBEDDING_CONFIG } from "./library/embed";
import { REBUILD_MAX_DOCUMENTS } from "./library/retrievalEval";
import { UsageKind } from "./library/usage";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const ADMIN = "admin-user";
const OTHER = "other-admin-user";
const MEMBER = "member-user";

let failEmbedding = false;
let inputs: string[][] = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  failEmbedding = false;
  inputs = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      const body: { input: string[] } = JSON.parse(String(init.body));
      inputs.push(body.input);
      if (failEmbedding) return new Response(JSON.stringify({ error: { message: "No credit" } }), { status: 402 });
      return new Response(
        JSON.stringify({
          data: body.input.map((_text, index) => ({
            index,
            embedding: new Array<number>(EMBEDDING_CONFIG.dimensions).fill(0.5),
          })),
          usage: { prompt_tokens: body.input.length },
        }),
      );
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    await ctx.db.insert("userRoles", { userId: ADMIN, role: Role.Admin });
    await ctx.db.insert("userRoles", { userId: OTHER, role: Role.Admin });
  });
  return t;
}

type Test = Awaited<ReturnType<typeof setup>>;

type DocumentSpec = {
  userId: string;
  slug: string;
  text: string | null;
  status?: (typeof DocumentStatus)[keyof typeof DocumentStatus];
};

async function readyDocument(t: Test, spec: DocumentSpec): Promise<Id<"documents">> {
  const { userId, slug, text, status = DocumentStatus.Ready } = spec;
  return await t.run(async (ctx) => {
    const textFileId = text === null ? undefined : await ctx.storage.store(new Blob([text]));
    const documentId = await ctx.db.insert("documents", {
      userId,
      url: `https://example.com/${slug}`,
      cleanUrl: `https://example.com/${slug}`,
      title: slug,
      kind: "webPage",
      status,
      ...(textFileId ? { textFileId } : {}),
    });
    const sectionId = await ctx.db.insert("sections", { userId, documentId, heading: "Old", order: 0 });
    await ctx.db.insert("chunks", {
      userId,
      documentId,
      sectionId,
      text: "old chunk",
      order: 0,
      embedding: new Array<number>(EMBEDDING_CONFIG.dimensions).fill(0.1),
      model: "old-model",
    });
    return documentId;
  });
}

async function chunksOf(t: Test, documentId: Id<"documents">) {
  return await t.run(async (ctx) =>
    ctx.db
      .query("chunks")
      .withIndex("by_documentId", (q) => q.eq("documentId", documentId))
      .collect(),
  );
}

describe("libraryRebuild.rebuild", () => {
  it("makes the Chunks again from the stored text with the current model", async () => {
    const t = await setup();
    const documentId = await readyDocument(t, {
      userId: ADMIN,
      slug: "a",
      text: "# Cats\n\nAll about cats.\n\n# Dogs\n\nAll about dogs.",
    });

    const result = await t.action(internal.libraryRebuild.rebuild, { userId: ADMIN, limit: 10 });

    expect(result).toMatchObject({ rebuilt: 1, skipped: 0, failed: 0, nextCursor: null });
    const chunks = await chunksOf(t, documentId);
    expect(chunks.map((chunk) => chunk.text).sort()).toEqual(["All about cats.", "All about dogs."]);
    expect(chunks.every((chunk) => chunk.model === EMBEDDING_CONFIG.model)).toBe(true);
    const sections = await t.run(async (ctx) => ctx.db.query("sections").collect());
    expect(sections.map((section) => section.heading).sort()).toEqual(["Cats", "Dogs"]);
    const document = await t.run(async (ctx) => ctx.db.get(documentId));
    expect(document?.status).toBe(DocumentStatus.Ready);
  });

  it("is idempotent: a second run leaves the same Chunks", async () => {
    const t = await setup();
    const documentId = await readyDocument(t, { userId: ADMIN, slug: "a", text: "# Cats\n\nAll about cats." });

    await t.action(internal.libraryRebuild.rebuild, { userId: ADMIN, limit: 10 });
    await t.action(internal.libraryRebuild.rebuild, { userId: ADMIN, limit: 10 });

    expect((await chunksOf(t, documentId)).map((chunk) => chunk.text)).toEqual(["All about cats."]);
  });

  it("records one indexing usage event for each rebuilt Document", async () => {
    const t = await setup();
    await readyDocument(t, { userId: ADMIN, slug: "a", text: "# Cats\n\nAll about cats." });

    await t.action(internal.libraryRebuild.rebuild, { userId: ADMIN, limit: 10 });

    const events = await t.run(async (ctx) => ctx.db.query("usageEvents").collect());
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ userId: ADMIN, kind: UsageKind.Indexing, chunkCount: 1 });
  });

  it("skips a Document with no text file, and ignores pending Documents and other users", async () => {
    const t = await setup();
    await readyDocument(t, { userId: ADMIN, slug: "no-text", text: null });
    const pending = await readyDocument(t, {
      userId: ADMIN,
      slug: "pending",
      text: "# A\n\nText.",
      status: DocumentStatus.Pending,
    });
    const other = await readyDocument(t, { userId: OTHER, slug: "other", text: "# A\n\nText." });

    const result = await t.action(internal.libraryRebuild.rebuild, { userId: ADMIN, limit: 10 });

    expect(result).toMatchObject({ rebuilt: 0, skipped: 1, failed: 0 });
    expect((await chunksOf(t, pending))[0]?.text).toBe("old chunk");
    expect((await chunksOf(t, other))[0]?.text).toBe("old chunk");
    expect(inputs).toHaveLength(0);
  });

  it("keeps the old Chunks when the embedding call fails", async () => {
    const t = await setup();
    const documentId = await readyDocument(t, { userId: ADMIN, slug: "a", text: "# Cats\n\nAll about cats." });
    failEmbedding = true;

    const result = await t.action(internal.libraryRebuild.rebuild, { userId: ADMIN, limit: 10 });

    expect(result).toMatchObject({ rebuilt: 0, failed: 1 });
    expect((await chunksOf(t, documentId))[0]?.text).toBe("old chunk");
  });

  it("works in pages with a cursor", async () => {
    const t = await setup();
    await readyDocument(t, { userId: ADMIN, slug: "a", text: "# A\n\nOne." });
    await readyDocument(t, { userId: ADMIN, slug: "b", text: "# B\n\nTwo." });
    await readyDocument(t, { userId: ADMIN, slug: "c", text: "# C\n\nThree." });

    const first = await t.action(internal.libraryRebuild.rebuild, { userId: ADMIN, limit: 2 });
    expect(first.rebuilt).toBe(2);
    expect(first.nextCursor).not.toBeNull();
    const second = await t.action(internal.libraryRebuild.rebuild, {
      userId: ADMIN,
      limit: 2,
      cursor: first.nextCursor,
    });
    expect(second.rebuilt).toBe(1);
    expect(second.nextCursor).toBeNull();
  });

  it("refuses a member and a limit out of range", async () => {
    const t = await setup();
    await expect(t.action(internal.libraryRebuild.rebuild, { userId: MEMBER, limit: 5 })).rejects.toThrow(
      "not an admin",
    );
    for (const limit of [0, 1.5, REBUILD_MAX_DOCUMENTS + 1]) {
      await expect(t.action(internal.libraryRebuild.rebuild, { userId: ADMIN, limit })).rejects.toThrow("from 1 to");
    }
  });

  it("removes the new Sections and Chunks when a write fails, and keeps the old ones", async () => {
    const t = await setup();
    const documentId = await readyDocument(t, { userId: ADMIN, slug: "a", text: "# Cats\n\nAll about cats." });

    const inserted = await t.mutation(internal.libraryRebuild.insertSectionsOfReady, { documentId, headings: ["New"] });
    const [newSectionId] = inserted?.sectionIds ?? [];
    if (!newSectionId) throw new Error("The Section was not inserted.");
    await t.mutation(internal.libraryRebuild.insertChunksOfReady, {
      documentId,
      chunks: [
        {
          sectionId: newSectionId,
          text: "new chunk",
          order: 0,
          embedding: new Array<number>(EMBEDDING_CONFIG.dimensions).fill(0.2),
        },
      ],
    });
    expect(await chunksOf(t, documentId)).toHaveLength(2);

    await t.mutation(internal.libraryRebuild.deleteSectionsOfReady, {
      documentId,
      sectionIds: inserted?.sectionIds ?? [],
    });

    expect((await chunksOf(t, documentId)).map((chunk) => chunk.text)).toEqual(["old chunk"]);
    const sections = await t.run(async (ctx) => ctx.db.query("sections").collect());
    expect(sections.map((section) => section.heading)).toEqual(["Old"]);
  });
});
