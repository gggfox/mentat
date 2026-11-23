// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ErrorMessage, Role } from "./lib";
import { DocumentStatus } from "./library/document";
import { EMBEDDING_CONFIG } from "./library/embed";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const ADMIN = "admin-user";
const OTHER_ADMIN = "other-admin-user";
const MEMBER = "member-user";

/**
 * Makes a fake vector from a text. Texts that contain the same keyword get the same vector,
 * so the search test can predict the nearest Chunk.
 */
function fakeVector(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_CONFIG.dimensions).fill(0);
  if (text.includes("cats")) vector[0] = 1;
  else if (text.includes("dogs")) vector[1] = 1;
  else vector[2] = 1;
  return vector;
}

type EmbeddingRequest = { model: string; input: string[] };
let requests: EmbeddingRequest[] = [];
let failNext = false;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  requests = [];
  failNext = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as EmbeddingRequest;
      requests.push(body);
      if (failNext) {
        return new Response(JSON.stringify({ error: { message: "No credit" } }), {
          status: 402,
        });
      }
      return new Response(
        JSON.stringify({
          data: body.input.map((text, index) => ({
            index,
            embedding: fakeVector(text),
          })),
        })
      );
    })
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
    await ctx.db.insert("userRoles", { userId: OTHER_ADMIN, role: Role.Admin });
  });
  return {
    t,
    admin: t.withIdentity({ subject: ADMIN }),
    otherAdmin: t.withIdentity({ subject: OTHER_ADMIN }),
    member: t.withIdentity({ subject: MEMBER }),
  };
}

/** Makes a pending Document with a stored text, as after a good extraction. */
async function extractedDocument(
  t: Awaited<ReturnType<typeof setup>>["t"],
  userId: string,
  text: string
): Promise<Id<"documents">> {
  return await t.run(async (ctx) => {
    const textFileId = await ctx.storage.store(new Blob([text]));
    return await ctx.db.insert("documents", {
      userId,
      url: `https://example.com/${userId}`,
      cleanUrl: `https://example.com/${userId}`,
      title: "Pets",
      kind: "webPage",
      status: DocumentStatus.Pending,
      textFileId,
    });
  });
}

const PETS_TEXT = "# Cats\n\nAll about cats.\n\n# Dogs\n\nAll about dogs.";

describe("documentsIndex.index", () => {
  it("stores Sections and Chunks with vectors, and marks the Document ready", async () => {
    const { t } = await setup();
    const documentId = await extractedDocument(t, ADMIN, PETS_TEXT);

    await t.action(internal.documentsIndex.index, { documentId });

    const { document, sections, chunks } = await t.run(async (ctx) => ({
      document: await ctx.db.get(documentId),
      sections: await ctx.db.query("sections").collect(),
      chunks: await ctx.db.query("chunks").collect(),
    }));
    expect(document?.status).toBe(DocumentStatus.Ready);
    expect(sections.map((s) => [s.heading, s.order])).toEqual([
      ["Cats", 0],
      ["Dogs", 1],
    ]);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toMatchObject({
      userId: ADMIN,
      documentId,
      sectionId: sections[0]._id,
      text: "All about cats.",
      order: 0,
      model: EMBEDDING_CONFIG.model,
    });
    expect(chunks[0].embedding).toHaveLength(EMBEDDING_CONFIG.dimensions);
  });

  it("sends the title and the heading before the Chunk text, in one batch", async () => {
    const { t } = await setup();
    const documentId = await extractedDocument(t, ADMIN, PETS_TEXT);

    await t.action(internal.documentsIndex.index, { documentId });

    expect(requests).toEqual([
      {
        model: EMBEDDING_CONFIG.model,
        input: ["Pets\n\nCats\n\nAll about cats.", "Pets\n\nDogs\n\nAll about dogs."],
        dimensions: EMBEDDING_CONFIG.dimensions,
      },
    ]);
  });

  it("splits many Chunks into batches", async () => {
    const { t } = await setup();
    const count = EMBEDDING_CONFIG.batchSize + 1;
    const text = Array.from({ length: count }, (_, i) => `# H${i}\n\nText ${i}`).join("\n\n");
    const documentId = await extractedDocument(t, ADMIN, text);

    await t.action(internal.documentsIndex.index, { documentId });

    expect(requests.map((r) => r.input.length)).toEqual([EMBEDDING_CONFIG.batchSize, 1]);
    const chunks = await t.run((ctx) => ctx.db.query("chunks").collect());
    expect(chunks).toHaveLength(count);
  });

  it("marks the Document failed when the embedding call fails", async () => {
    const { t } = await setup();
    const documentId = await extractedDocument(t, ADMIN, PETS_TEXT);
    failNext = true;

    await t.action(internal.documentsIndex.index, { documentId });

    const document = await t.run((ctx) => ctx.db.get(documentId));
    expect(document).toMatchObject({
      status: DocumentStatus.Failed,
      error: "The embedding call failed: No credit",
    });
    const chunks = await t.run((ctx) => ctx.db.query("chunks").collect());
    expect(chunks).toHaveLength(0);
  });

  it("removes the old Chunks when it runs again", async () => {
    const { t } = await setup();
    const documentId = await extractedDocument(t, ADMIN, PETS_TEXT);
    await t.action(internal.documentsIndex.index, { documentId });
    await t.run((ctx) => ctx.db.patch(documentId, { status: DocumentStatus.Pending }));

    await t.action(internal.documentsIndex.index, { documentId });

    const { sections, chunks } = await t.run(async (ctx) => ({
      sections: await ctx.db.query("sections").collect(),
      chunks: await ctx.db.query("chunks").collect(),
    }));
    expect(sections).toHaveLength(2);
    expect(chunks).toHaveLength(2);
  });
});

describe("documents.remove", () => {
  it("deletes the Sections and Chunks of the Document", async () => {
    const { t, admin } = await setup();
    const documentId = await extractedDocument(t, ADMIN, PETS_TEXT);
    await t.action(internal.documentsIndex.index, { documentId });

    await admin.mutation(api.documents.remove, { id: documentId });

    const { sections, chunks } = await t.run(async (ctx) => ({
      sections: await ctx.db.query("sections").collect(),
      chunks: await ctx.db.query("chunks").collect(),
    }));
    expect(sections).toHaveLength(0);
    expect(chunks).toHaveLength(0);
  });
});

describe("chunks.search", () => {
  it("returns the nearest Chunks with the Document title, Section, link, and score", async () => {
    const { t, admin } = await setup();
    const documentId = await extractedDocument(t, ADMIN, PETS_TEXT);
    await t.action(internal.documentsIndex.index, { documentId });

    const results = await admin.action(api.chunks.search, {
      question: "Tell me about dogs",
      limit: 1,
    });

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      documentId,
      documentTitle: "Pets",
      url: `https://example.com/${ADMIN}`,
      sectionHeading: "Dogs",
      text: "All about dogs.",
    });
    expect(results[0].score).toBeCloseTo(1);
  });

  it("returns only the Chunks of the current user", async () => {
    const { t, admin } = await setup();
    const own = await extractedDocument(t, ADMIN, PETS_TEXT);
    const other = await extractedDocument(t, OTHER_ADMIN, PETS_TEXT);
    await t.action(internal.documentsIndex.index, { documentId: own });
    await t.action(internal.documentsIndex.index, { documentId: other });

    const results = await admin.action(api.chunks.search, { question: "cats" });

    expect(results.length).toBeGreaterThan(0);
    expect(results.every((result) => result.documentId === own)).toBe(true);
  });

  it("returns nothing for an empty question and does not call the model", async () => {
    const { admin } = await setup();

    expect(await admin.action(api.chunks.search, { question: "   " })).toEqual([]);
    expect(requests).toHaveLength(0);
  });

  it("refuses a member", async () => {
    const { member } = await setup();

    await expect(
      member.action(api.chunks.search, { question: "cats" })
    ).rejects.toThrow(ErrorMessage.NotAuthorized);
  });
});
