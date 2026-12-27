// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ErrorMessage, Role } from "./lib";
import { DocumentStatus } from "./library/document";
import { EMBEDDING_CONFIG } from "./library/embed";
import { FactError, MAX_FIELD_LENGTH } from "./review/fact";
import { LIBRARY_MCP_CONFIG } from "./library/mcpTools";
import { hashAccessToken } from "./accessTokens";
import { LinkQueueError } from "./review/linkQueue";
import { SourceError } from "./review/source";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const ADMIN = "admin-user";
const OTHER_ADMIN = "other-admin-user";
const MEMBER = "member-user";

function fakeVector(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_CONFIG.dimensions).fill(0);
  if (text.includes("cats")) vector[0] = 1;
  else if (text.includes("dogs")) vector[1] = 1;
  else vector[2] = 1;
  return vector;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  vi.stubEnv("CONVEX_SITE_URL", "https://test.convex.site");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as { input: string[] };
      return new Response(
        JSON.stringify({
          data: body.input.map((text, index) => ({
            index,
            embedding: fakeVector(text),
          })),
          usage: { prompt_tokens: 3, cost: 0.000001 },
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

type Test = ReturnType<typeof convexTest>;

async function setup() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    await ctx.db.insert("userRoles", { userId: ADMIN, role: Role.Admin });
    await ctx.db.insert("userRoles", { userId: OTHER_ADMIN, role: Role.Admin });
  });
  const adminToken = await createToken(t, ADMIN);
  const otherAdminToken = await createToken(t, OTHER_ADMIN);
  return { t, adminToken, otherAdminToken };
}

async function createToken(t: Test, userId: string): Promise<string> {
  const { token } = await t.withIdentity({ subject: userId }).action(api.accessTokens.create, { name: "Test" });
  return token;
}

/** Saves a Document with a text and indexes it, as after a good extraction. */
async function indexedDocument(t: Test, userId: string, text: string): Promise<Id<"documents">> {
  const documentId = await t.run(async (ctx) => {
    const textFileId = await ctx.storage.store(new Blob([text]));
    return await ctx.db.insert("documents", {
      userId,
      url: `https://example.com/${userId}`,
      cleanUrl: `https://example.com/${userId}`,
      title: `Pets of ${userId}`,
      kind: "webPage",
      status: DocumentStatus.Pending,
      textFileId,
    });
  });
  await t.action(internal.documentsIndex.index, { documentId });
  return documentId;
}

async function tagDocument(t: Test, userId: string, documentId: Id<"documents">, names: string[]): Promise<void> {
  await t.run(async (ctx) => {
    for (const [position, name] of names.entries()) {
      const key = name.toLowerCase();
      const existing = await ctx.db
        .query("tags")
        .filter((q) => q.and(q.eq(q.field("userId"), userId), q.eq(q.field("key"), key)))
        .unique();
      const tagId = existing?._id ?? (await ctx.db.insert("tags", { userId, name, key }));
      await ctx.db.insert("documentTags", { userId, documentId, tagId, position });
    }
  });
}

const PETS_TEXT = "# Cats\n\nAll about cats.\n\n# Dogs\n\nAll about dogs.";

async function post(t: Test, token: string | null, body: unknown): Promise<Response> {
  return await t.fetch("/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

type ToolResult = { isError?: boolean; content: { text: string }[] };

async function callTool(t: Test, token: string, name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const response = await post(t, token, {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name, arguments: args },
  });
  expect(response.status).toBe(200);
  const { result } = (await response.json()) as { result: ToolResult };
  return result;
}

async function callToolJson<T>(t: Test, token: string, name: string, args: Record<string, unknown>): Promise<T> {
  const result = await callTool(t, token, name, args);
  expect(result.isError, result.content[0]?.text).toBeFalsy();
  return JSON.parse(result.content[0].text) as T;
}

describe("the MCP server access", () => {
  it("refuses a request with no token", async () => {
    const { t } = await setup();
    const response = await post(t, null, { jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(response.status).toBe(401);
  });

  it("refuses an unknown token", async () => {
    const { t } = await setup();
    const response = await post(t, "mentat_not-a-real-token", {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    });
    expect(response.status).toBe(401);
  });

  it("refuses the token of a user who is not an admin", async () => {
    const { t, adminToken } = await setup();
    await t.run(async (ctx) => {
      const role = await ctx.db
        .query("userRoles")
        .withIndex("by_userId", (q) => q.eq("userId", ADMIN))
        .unique();
      if (role) await ctx.db.delete(role._id);
      await ctx.db.insert("userRoles", { userId: MEMBER, role: Role.Member });
    });
    const response = await post(t, adminToken, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    });
    expect(response.status).toBe(403);
  });

  it("lists the tools", async () => {
    const { t, adminToken } = await setup();
    const response = await post(t, adminToken, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    });
    const { result } = (await response.json()) as {
      result: { tools: { name: string }[] };
    };
    expect(result.tools.map((tool) => tool.name)).toEqual([
      "search",
      "list_tags",
      "get_interest_profile",
      "save",
      "get_document",
      "list_sections",
      "get_section",
      "get_figure",
      "create_fact",
      "update_fact",
      "get_fact",
      "search_facts",
      "list_due",
      "next_review_card",
      "grade_card",
      "archive_fact",
      "list_archive",
      "restore_fact",
      "list_queue",
      "start_queue_item",
      "finish_queue_item",
      "fail_queue_item",
      "list_trips",
      "get_trip",
      "create_trip",
      "add_trip_item",
      "update_trip_item",
      "remove_trip_item",
      "set_trip_status",
      "list_diagrams",
      "get_diagram",
      "create_diagram",
      "update_diagram",
      "search_bookmarks",
      "list_bookmark_folders",
      "add_bookmark",
      "move_bookmarks",
      "delete_bookmarks",
      "get_study_history",
      "start_study_session",
      "record_attempt",
      "show_figure",
      "finish_study_session",
      "update_learning_record",
      "delete_learning_record",
    ]);
  });
});

describe("the search tool", () => {
  it("returns the nearest Chunks with the Document title, Section, link, and score", async () => {
    const { t, adminToken } = await setup();
    const documentId = await indexedDocument(t, ADMIN, PETS_TEXT);

    const results = await callToolJson<Record<string, unknown>[]>(t, adminToken, "search", { query: "cats", limit: 1 });

    expect(results).toEqual([
      expect.objectContaining({
        documentId,
        documentTitle: `Pets of ${ADMIN}`,
        url: `https://example.com/${ADMIN}`,
        sectionHeading: "Cats",
        text: "All about cats.",
        score: expect.any(Number),
      }),
    ]);
  });

  it("logs one wide event with the tool, the user ID and the embedding cost, and no question", async () => {
    const { t, adminToken } = await setup();
    await indexedDocument(t, ADMIN, PETS_TEXT);
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    await callToolJson(t, adminToken, "search", { query: "secret cats question" });

    const events = info.mock.calls
      .map(([line]) => JSON.parse(String(line)) as Record<string, unknown>)
      .filter((event) => event["function"] === "mcp");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: "http",
      outcome: "success",
      http: { method: "POST", route: "/mcp", status_code: 200 },
      user: { id: ADMIN },
      mcp: { rpc_method: "tools/call", tool: "search" },
      search: { result_count: 2 },
      embedding: { model: EMBEDDING_CONFIG.model, calls: 1, tokens: 3 },
    });
    const text = JSON.stringify(events[0]);
    expect(text).not.toContain("secret");
    expect(text).not.toContain(adminToken);
    info.mockRestore();
  });

  it("refuses a limit above the maximum", async () => {
    const { t, adminToken } = await setup();
    const result = await callTool(t, adminToken, "search", {
      query: "cats",
      limit: 1000,
    });
    expect(result.isError).toBe(true);
  });
});

describe("the search tool with Tags", () => {
  async function twoDocuments() {
    const base = await setup();
    const tagged = await indexedDocument(base.t, ADMIN, PETS_TEXT);
    const untagged = await indexedSecondDocument(base.t);
    await tagDocument(base.t, ADMIN, tagged, ["Pets", "Home"]);
    return { ...base, tagged, untagged };
  }

  async function indexedSecondDocument(t: Test): Promise<Id<"documents">> {
    const documentId = await t.run(async (ctx) => {
      const textFileId = await ctx.storage.store(new Blob([PETS_TEXT]));
      return await ctx.db.insert("documents", {
        userId: ADMIN,
        url: "https://example.com/second",
        cleanUrl: "https://example.com/second",
        title: "Second",
        kind: "webPage",
        status: DocumentStatus.Pending,
        textFileId,
      });
    });
    await t.action(internal.documentsIndex.index, { documentId });
    return documentId;
  }

  type Hit = { documentId: string };

  it("keeps only the Chunks of Documents with the Tag, ignoring case", async () => {
    const { t, adminToken, tagged } = await twoDocuments();

    const all = await callToolJson<Hit[]>(t, adminToken, "search", {
      query: "cats",
      limit: 50,
    });
    expect(new Set(all.map((r) => r.documentId)).size).toBe(2);

    const filtered = await callToolJson<Hit[]>(t, adminToken, "search", {
      query: "cats",
      tags: ["pETS"],
      limit: 50,
    });
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((r) => r.documentId === tagged)).toBe(true);
  });

  it("needs all the given Tags", async () => {
    const { t, adminToken, tagged, untagged } = await twoDocuments();
    const both = await callToolJson<Hit[]>(t, adminToken, "search", {
      query: "cats",
      tags: ["pets", "home"],
    });
    expect(both.every((r) => r.documentId === tagged)).toBe(true);
    expect(both.length).toBeGreaterThan(0);

    await tagDocument(t, ADMIN, untagged, ["Work"]);
    const missing = await callToolJson<Hit[]>(t, adminToken, "search", {
      query: "cats",
      tags: ["pets", "work"],
    });
    expect(missing).toEqual([]);
  });

  it("returns nothing for an unknown Tag", async () => {
    const { t, adminToken } = await twoDocuments();
    const results = await callToolJson<Hit[]>(t, adminToken, "search", {
      query: "cats",
      tags: ["nothing"],
    });
    expect(results).toEqual([]);
  });

  it("applies the limit after the Tag filter", async () => {
    const { t, adminToken } = await twoDocuments();
    const results = await callToolJson<Hit[]>(t, adminToken, "search", {
      query: "cats",
      tags: ["pets"],
      limit: 1,
    });
    expect(results).toHaveLength(1);
  });

  it("does not use a Tag of another user", async () => {
    const { t, adminToken, otherAdminToken } = await twoDocuments();
    const otherDocument = await indexedDocument(t, OTHER_ADMIN, PETS_TEXT);
    await tagDocument(t, OTHER_ADMIN, otherDocument, ["Secret"]);

    const own = await callToolJson<Hit[]>(t, adminToken, "search", {
      query: "cats",
      tags: ["secret"],
    });
    expect(own).toEqual([]);
    const theirs = await callToolJson<Hit[]>(t, otherAdminToken, "search", {
      query: "cats",
      tags: ["secret"],
    });
    expect(theirs.length).toBeGreaterThan(0);
  });

  it("refuses more than five Tags", async () => {
    const { t, adminToken } = await setup();
    const result = await callTool(t, adminToken, "search", {
      query: "cats",
      tags: ["a", "b", "c", "d", "e", "f"],
    });
    expect(result.isError).toBe(true);
  });
});

describe("the list_tags tool", () => {
  it("returns the Tags of the token user in alphabetical order", async () => {
    const { t, adminToken, otherAdminToken } = await setup();
    const documentId = await indexedDocument(t, ADMIN, PETS_TEXT);
    await tagDocument(t, ADMIN, documentId, ["Zoo", "Animals"]);
    const otherDocumentId = await indexedDocument(t, OTHER_ADMIN, PETS_TEXT);
    await tagDocument(t, OTHER_ADMIN, otherDocumentId, ["Secret"]);

    const tags = await callToolJson<{ name: string }[]>(t, adminToken, "list_tags", {});
    expect(tags.map((tag) => tag.name)).toEqual(["Animals", "Zoo"]);

    const others = await callToolJson<{ name: string }[]>(t, otherAdminToken, "list_tags", {});
    expect(others.map((tag) => tag.name)).toEqual(["Secret"]);
  });

  it("returns an empty list for a user with no Tags", async () => {
    const { t, adminToken } = await setup();
    expect(await callToolJson(t, adminToken, "list_tags", {})).toEqual([]);
  });
});

describe("the get_interest_profile tool", () => {
  type Entry = { name: string; count: number; lastSavedAt: number };

  it("ranks the Tags of the token user and hides the Tags of others", async () => {
    const { t, adminToken } = await setup();
    const first = await indexedDocument(t, ADMIN, PETS_TEXT);
    const second = await indexedDocument(t, ADMIN, PETS_TEXT);
    await tagDocument(t, ADMIN, first, ["Rare", "Common"]);
    await tagDocument(t, ADMIN, second, ["Common"]);
    const otherDocumentId = await indexedDocument(t, OTHER_ADMIN, PETS_TEXT);
    await tagDocument(t, OTHER_ADMIN, otherDocumentId, ["Secret", "Common"]);

    const profile = await callToolJson<Entry[]>(t, adminToken, "get_interest_profile", {});
    expect(profile.map((tag) => [tag.name, tag.count])).toEqual([
      ["Common", 2],
      ["Rare", 1],
    ]);
    expect(profile[0]?.lastSavedAt).toBeGreaterThan(0);
  });

  it("applies the limit and refuses a limit over 50", async () => {
    const { t, adminToken } = await setup();
    const documentId = await indexedDocument(t, ADMIN, PETS_TEXT);
    await tagDocument(t, ADMIN, documentId, ["A", "B"]);
    expect(await callToolJson<Entry[]>(t, adminToken, "get_interest_profile", { limit: 1 })).toHaveLength(1);
    const result = await callTool(t, adminToken, "get_interest_profile", { limit: 51 });
    expect(result.isError).toBe(true);
  });

  it("returns an empty list for an empty Library", async () => {
    const { t, adminToken } = await setup();
    expect(await callToolJson(t, adminToken, "get_interest_profile", {})).toEqual([]);
  });
});

describe("the save tool", () => {
  it("saves a new link, then flags the same link as a duplicate", async () => {
    const { t, adminToken } = await setup();

    const first = await callToolJson<{ documentId: string; duplicate: boolean }>(t, adminToken, "save", {
      link: "https://example.com/article?utm_source=x",
      note: "Read later",
    });
    const second = await callToolJson<{ documentId: string; duplicate: boolean }>(t, adminToken, "save", {
      link: "https://example.com/article",
    });

    expect(first.duplicate).toBe(false);
    expect(second).toEqual({ documentId: first.documentId, duplicate: true });
    const documents = await t.run((ctx) => ctx.db.query("documents").collect());
    expect(documents).toEqual([expect.objectContaining({ userId: ADMIN, note: "Read later" })]);
  });

  it("refuses a link that is not a web link", async () => {
    const { t, adminToken } = await setup();
    const result = await callTool(t, adminToken, "save", { link: "ftp://x" });
    expect(result).toMatchObject({ isError: true });
    expect(result.content[0].text).toContain(ErrorMessage.InvalidLink);
  });
});

describe("the get_document tool", () => {
  it("returns the full text of a short Document", async () => {
    const { t, adminToken } = await setup();
    const documentId = await indexedDocument(t, ADMIN, PETS_TEXT);

    const document = await callToolJson<Record<string, unknown>>(t, adminToken, "get_document", { id: documentId });

    expect(document).toMatchObject({
      id: documentId,
      status: DocumentStatus.Ready,
      text: PETS_TEXT,
    });
    expect(document).not.toHaveProperty("sections");
  });

  it("returns the Sections of a long Document", async () => {
    const { t, adminToken } = await setup();
    const longText = `# Cats\n\n${"cats ".repeat(LIBRARY_MCP_CONFIG.maxFullTextBytes / 5)}\n\n# Dogs\n\nAll about dogs.`;
    const documentId = await indexedDocument(t, ADMIN, longText);

    const document = await callToolJson<{
      text?: string;
      sections: { heading: string; order: number }[];
    }>(t, adminToken, "get_document", { id: documentId });

    expect(document.text).toBeUndefined();
    expect(document.sections).toEqual([
      expect.objectContaining({ heading: "Cats", order: 0 }),
      expect.objectContaining({ heading: "Dogs", order: 1 }),
    ]);
  });

  it("refuses an ID that is not a Document ID", async () => {
    const { t, adminToken } = await setup();
    const result = await callTool(t, adminToken, "get_document", {
      id: "not-an-id",
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(ErrorMessage.DocumentNotFound);
  });
});

describe("the get_section tool", () => {
  it("returns the text of one Section", async () => {
    const { t, adminToken } = await setup();
    await indexedDocument(t, ADMIN, PETS_TEXT);
    const sections = await t.run((ctx) => ctx.db.query("sections").collect());
    const dogs = sections.find((section) => section.heading === "Dogs");

    const section = await callToolJson<Record<string, unknown>>(t, adminToken, "get_section", { id: dogs?._id });

    expect(section).toMatchObject({
      heading: "Dogs",
      text: "All about dogs.",
      truncated: false,
    });
  });
});

describe("a token of one user", () => {
  it("cannot read or find the data of another user", async () => {
    const { t, adminToken, otherAdminToken } = await setup();
    await indexedDocument(t, ADMIN, PETS_TEXT);
    const otherDocumentId = await indexedDocument(t, OTHER_ADMIN, PETS_TEXT);
    const otherSection = await t.run((ctx) =>
      ctx.db
        .query("sections")
        .withIndex("by_documentId", (q) => q.eq("documentId", otherDocumentId))
        .first(),
    );

    const results = await callToolJson<{ documentId: string }[]>(t, adminToken, "search", { query: "cats" });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((r) => r.documentId !== otherDocumentId)).toBe(true);

    const document = await callTool(t, adminToken, "get_document", {
      id: otherDocumentId,
    });
    expect(document.isError).toBe(true);
    expect(document.content[0].text).toContain(ErrorMessage.DocumentNotFound);

    const section = await callTool(t, adminToken, "get_section", {
      id: otherSection?._id,
    });
    expect(section.isError).toBe(true);
    expect(section.content[0].text).toContain(ErrorMessage.SectionNotFound);

    const own = await callToolJson<{ id: string }>(t, otherAdminToken, "get_document", { id: otherDocumentId });
    expect(own.id).toBe(otherDocumentId);
  });
});

type FactView = {
  id: string;
  type: string;
  front: string;
  back: string;
  tags: string[];
  documentId?: string;
  quote?: string;
};

const SOURCE = { kind: "book", title: "Pets", location: "Ch. 1" };

async function createFact(t: Test, token: string, args: Record<string, unknown> = {}) {
  const { id } = await callToolJson<{ id: string }>(t, token, "create_fact", {
    type: "basic",
    front: "What is a cat?",
    back: "An animal",
    tags: ["general"],
    source: SOURCE,
    ...args,
  });
  return id;
}

describe("the create_fact tool", () => {
  it("makes a Fact with its Cards and Tags in the factTags table", async () => {
    const { t, adminToken } = await setup();
    const id = await createFact(t, adminToken, {
      type: "basicReverse",
      front: "  Front  ",
      back: "Back",
      tags: ["Pets", "Cats"],
    });
    const stored = await t.run(async (ctx) => {
      const fact = await ctx.db.query("facts").first();
      return {
        fact,
        cards: await ctx.db.query("cards").collect(),
        links: await ctx.db.query("factTags").collect(),
      };
    });
    expect(stored.fact).toMatchObject({ _id: id, userId: ADMIN, front: "Front" });
    expect(stored.cards.map((card) => card.direction).sort()).toEqual(["backToFront", "frontToBack"]);
    expect(stored.links).toHaveLength(2);
  });

  it("links a Document of the user with a Quote", async () => {
    const { t, adminToken } = await setup();
    const documentId = await indexedDocument(t, ADMIN, PETS_TEXT);
    const id = await createFact(t, adminToken, { documentId, quote: "All about cats." });
    const [fact] = await callToolJson<FactView[]>(t, adminToken, "search_facts", {
      text: "cat",
    });
    expect(fact).toMatchObject({ id, documentId, quote: "All about cats." });
  });

  it("refuses an empty Front, an empty Back, and a field that is too long", async () => {
    const { t, adminToken } = await setup();
    const empty = await callTool(t, adminToken, "create_fact", {
      source: SOURCE,
      tags: ["general"],
      type: "basic",
      front: "  ",
      back: "x",
    });
    expect(empty.isError).toBe(true);
    expect(empty.content[0].text).toContain(FactError.EmptyFront);
    const emptyBack = await callTool(t, adminToken, "create_fact", {
      source: SOURCE,
      tags: ["general"],
      type: "basic",
      front: "x",
      back: " ",
    });
    expect(emptyBack.content[0].text).toContain(FactError.EmptyBack);
    const long = await callTool(t, adminToken, "create_fact", {
      source: SOURCE,
      tags: ["general"],
      type: "basic",
      front: "x".repeat(MAX_FIELD_LENGTH + 1),
      back: "x",
    });
    expect(long.isError).toBe(true);
  });

  it("refuses a Quote with no Document, an unknown type, and too many Tags", async () => {
    const { t, adminToken } = await setup();
    const quote = await callTool(t, adminToken, "create_fact", {
      source: SOURCE,
      tags: ["general"],
      type: "basic",
      front: "x",
      back: "y",
      quote: "z",
    });
    expect(quote.content[0].text).toContain(FactError.QuoteWithoutDocument);
    const type = await callTool(t, adminToken, "create_fact", {
      source: SOURCE,
      tags: ["general"],
      type: "nope",
      front: "x",
      back: "y",
    });
    expect(type.isError).toBe(true);
    const tags = await callTool(t, adminToken, "create_fact", {
      source: SOURCE,
      type: "basic",
      front: "x",
      back: "y",
      tags: ["a", "b", "c", "d", "e", "f"],
    });
    expect(tags.isError).toBe(true);
  });

  it("refuses a Document of another user", async () => {
    const { t, adminToken } = await setup();
    const otherDocumentId = await indexedDocument(t, OTHER_ADMIN, PETS_TEXT);
    const result = await callTool(t, adminToken, "create_fact", {
      source: SOURCE,
      tags: ["general"],
      type: "basic",
      front: "x",
      back: "y",
      documentId: otherDocumentId,
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(ErrorMessage.DocumentNotFound);
  });
});

describe("the update_fact tool", () => {
  it("changes only the given fields and keeps the Card schedule", async () => {
    const { t, adminToken } = await setup();
    const id = await createFact(t, adminToken, { tags: ["pets"] });
    const before = await t.run((ctx) => ctx.db.query("cards").first());
    const fact = await callToolJson<FactView>(t, adminToken, "update_fact", {
      id,
      back: "A pet",
    });
    expect(fact).toMatchObject({ id, front: "What is a cat?", back: "A pet", tags: ["pets"] });
    const after = await t.run((ctx) => ctx.db.query("cards").first());
    expect(after?.schedule).toEqual(before?.schedule);
  });

  it("changes the Tags and the Fact type", async () => {
    const { t, adminToken } = await setup();
    const id = await createFact(t, adminToken, { tags: ["pets"] });
    const fact = await callToolJson<FactView>(t, adminToken, "update_fact", {
      id,
      type: "basicReverse",
      tags: ["animals"],
    });
    expect(fact).toMatchObject({ type: "basicReverse", tags: ["animals"] });
    const cards = await t.run((ctx) => ctx.db.query("cards").collect());
    expect(cards).toHaveLength(2);
  });

  it("refuses an empty Front and a Fact of another user", async () => {
    const { t, adminToken, otherAdminToken } = await setup();
    const id = await createFact(t, adminToken);
    const empty = await callTool(t, adminToken, "update_fact", { id, front: " " });
    expect(empty.content[0].text).toContain(FactError.EmptyFront);
    const other = await callTool(t, otherAdminToken, "update_fact", { id, front: "x" });
    expect(other.isError).toBe(true);
    expect(other.content[0].text).toContain(ErrorMessage.FactNotFound);
    const bad = await callTool(t, adminToken, "update_fact", { id: "nope", front: "x" });
    expect(bad.content[0].text).toContain(ErrorMessage.FactNotFound);
  });
});

describe("the search_facts tool", () => {
  it("finds Facts by text, ignoring case, in the Front or the Back", async () => {
    const { t, adminToken } = await setup();
    await createFact(t, adminToken, { front: "Capital of France", back: "Paris" });
    await createFact(t, adminToken, { front: "Capital of Peru", back: "Lima" });
    const byFront = await callToolJson<FactView[]>(t, adminToken, "search_facts", {
      text: "FRANCE",
    });
    expect(byFront.map((fact) => fact.back)).toEqual(["Paris"]);
    const byBack = await callToolJson<FactView[]>(t, adminToken, "search_facts", {
      text: "lima",
    });
    expect(byBack.map((fact) => fact.front)).toEqual(["Capital of Peru"]);
  });

  it("finds Facts by Tag, and by Tag with text", async () => {
    const { t, adminToken } = await setup();
    await createFact(t, adminToken, { front: "A", tags: ["Geo"] });
    await createFact(t, adminToken, { front: "B", tags: ["Geo"] });
    await createFact(t, adminToken, { front: "C", tags: ["Other"] });
    const byTag = await callToolJson<FactView[]>(t, adminToken, "search_facts", {
      tag: "geo",
    });
    expect(byTag.map((fact) => fact.front).sort()).toEqual(["A", "B"]);
    const both = await callToolJson<FactView[]>(t, adminToken, "search_facts", {
      tag: "geo",
      text: "b",
    });
    expect(both.map((fact) => fact.front)).toEqual(["B"]);
    const none = await callToolJson<FactView[]>(t, adminToken, "search_facts", {
      tag: "unknown",
    });
    expect(none).toEqual([]);
  });

  it("applies the limit and refuses a limit above 50 or no criteria", async () => {
    const { t, adminToken } = await setup();
    for (const front of ["a1", "a2", "a3"]) await createFact(t, adminToken, { front });
    const limited = await callToolJson<FactView[]>(t, adminToken, "search_facts", {
      text: "a",
      limit: 2,
    });
    expect(limited).toHaveLength(2);
    const high = await callTool(t, adminToken, "search_facts", { text: "a", limit: 51 });
    expect(high.isError).toBe(true);
    const none = await callTool(t, adminToken, "search_facts", {});
    expect(none.isError).toBe(true);
  });
});

describe("the list_due tool", () => {
  it("lists new Cards with their Facts and applies the limit", async () => {
    const { t, adminToken } = await setup();
    await createFact(t, adminToken, { type: "basicReverse", tags: ["pets"] });
    const all = await callToolJson<{ cardId: string; direction: string; prompt: string; fact: FactView }[]>(
      t,
      adminToken,
      "list_due",
      {},
    );
    expect(all).toHaveLength(2);
    expect(all[0].fact).toMatchObject({ front: "What is a cat?", tags: ["pets"] });
    const one = await callToolJson<unknown[]>(t, adminToken, "list_due", { limit: 1 });
    expect(one).toHaveLength(1);
  });

  it("refuses a limit above 100", async () => {
    const { t, adminToken } = await setup();
    const result = await callTool(t, adminToken, "list_due", { limit: 101 });
    expect(result.isError).toBe(true);
  });
});

describe("the voice review tools", () => {
  async function dueCardId(t: Test, token: string): Promise<string> {
    const card = await callToolJson<{ cardId: string } | null>(t, token, "next_review_card", {});
    if (!card) throw new Error("No Due Card");
    return card.cardId;
  }

  it("returns the next Card with its prompt, answer and Fact type, and null when none is Due", async () => {
    const { t, adminToken } = await setup();
    expect(await callToolJson(t, adminToken, "next_review_card", {})).toBeNull();
    await createFact(t, adminToken, { tags: ["pets"] });
    const card = await callToolJson<Record<string, unknown>>(t, adminToken, "next_review_card", {});
    expect(card).toMatchObject({ prompt: "What is a cat?", factType: "basic", multipleChoice: null });
  });

  it("records a voice Review with the same next Due time as the app", async () => {
    const { t, adminToken } = await setup();
    await createFact(t, adminToken, { tags: ["pets"] });
    const cardId = await dueCardId(t, adminToken);
    const appCardId = await t.run(async (ctx) => {
      const card = await ctx.db.get(cardId as Id<"cards">);
      if (!card) throw new Error("No Card");
      return await ctx.db.insert("cards", { ...(({ _id, _creationTime, ...rest }) => rest)(card) });
    });
    const voice = await callToolJson<{ dueAt: number }>(t, adminToken, "grade_card", {
      cardId,
      suggestedGrade: "good",
      finalGrade: "hard",
      answerTranscript: "A small animal",
    });
    const app = await t.withIdentity({ subject: ADMIN }).mutation(api.cards.grade, { id: appCardId, grade: "hard" });
    expect(voice.dueAt).toBe(app.dueAt);
    const reviews = await t.run(async (ctx) => await ctx.db.query("reviews").collect());
    expect(reviews.find((review) => review.cardId === cardId)).toMatchObject({
      grade: "hard",
      suggestedGrade: "good",
      source: "mcp",
      answerTranscript: "A small animal",
    });
  });

  it("refuses a final grade easier than the suggested grade and saves no Review", async () => {
    const { t, adminToken } = await setup();
    await createFact(t, adminToken, { tags: ["pets"] });
    const cardId = await dueCardId(t, adminToken);
    const result = await callTool(t, adminToken, "grade_card", {
      cardId,
      suggestedGrade: "hard",
      finalGrade: "easy",
    });
    expect(result.isError).toBe(true);
    expect(await t.run(async (ctx) => await ctx.db.query("reviews").collect())).toEqual([]);
  });

  it("accepts the same grade and a harder grade", async () => {
    const { t, adminToken } = await setup();
    await createFact(t, adminToken, { tags: ["pets"] });
    const cardId = await dueCardId(t, adminToken);
    const same = await callTool(t, adminToken, "grade_card", { cardId, suggestedGrade: "good", finalGrade: "good" });
    expect(same.isError).not.toBe(true);
    const harder = await callTool(t, adminToken, "grade_card", { cardId, suggestedGrade: "good", finalGrade: "again" });
    expect(harder.isError).not.toBe(true);
  });

  it("refuses a Card of another user and a transcript above the limit", async () => {
    const { t, adminToken, otherAdminToken } = await setup();
    await createFact(t, adminToken, { tags: ["pets"] });
    const cardId = await dueCardId(t, adminToken);
    const other = await callTool(t, otherAdminToken, "grade_card", {
      cardId,
      suggestedGrade: "good",
      finalGrade: "good",
    });
    expect(other.isError).toBe(true);
    expect(await callToolJson(t, otherAdminToken, "next_review_card", {})).toBeNull();
    const long = await callTool(t, adminToken, "grade_card", {
      cardId,
      suggestedGrade: "good",
      finalGrade: "good",
      answerTranscript: "x".repeat(2001),
    });
    expect(long.isError).toBe(true);
    expect(await t.run(async (ctx) => await ctx.db.query("reviews").collect())).toEqual([]);
  });
});

describe("the Fact tools and a token of another user", () => {
  it("do not show the Facts of another user", async () => {
    const { t, adminToken, otherAdminToken } = await setup();
    await createFact(t, adminToken, { tags: ["pets"] });
    expect(await callToolJson<unknown[]>(t, otherAdminToken, "search_facts", { text: "cat" })).toEqual([]);
    expect(await callToolJson<unknown[]>(t, otherAdminToken, "search_facts", { tag: "pets" })).toEqual([]);
    expect(await callToolJson<unknown[]>(t, otherAdminToken, "list_due", {})).toEqual([]);
  });
});

describe("the Fact tools with a Multiple choice Fact", () => {
  const multipleChoice = {
    type: "multipleChoice",
    front: "Which animal barks?",
    back: undefined,
    choices: ["Cat", "Dog", "Cow"],
    answerIndex: 1,
    explanation: "Dogs bark.",
  };

  it("makes one Card and keeps the Choices, the answer and the explanation", async () => {
    const { t, adminToken } = await setup();
    const id = await createFact(t, adminToken, multipleChoice);
    const fact = await callToolJson<FactView & { choices: string[]; answerIndex: number }>(
      t,
      adminToken,
      "update_fact",
      { id },
    );
    expect(fact).toMatchObject({
      type: "multipleChoice",
      back: "Dog",
      choices: ["Cat", "Dog", "Cow"],
      answerIndex: 1,
      explanation: "Dogs bark.",
    });
    const cards = await t.run(async (ctx) => await ctx.db.query("cards").collect());
    expect(cards).toHaveLength(1);
  });

  it("changes only the answer and keeps the Choices", async () => {
    const { t, adminToken } = await setup();
    const id = await createFact(t, adminToken, multipleChoice);
    const fact = await callToolJson<FactView & { choices: string[]; answerIndex: number }>(
      t,
      adminToken,
      "update_fact",
      { id, answerIndex: 2 },
    );
    expect(fact).toMatchObject({ back: "Cow", choices: ["Cat", "Dog", "Cow"], answerIndex: 2 });
  });

  it("drops the Choices when the type changes to Basic", async () => {
    const { t, adminToken } = await setup();
    const id = await createFact(t, adminToken, multipleChoice);
    const fact = await callToolJson<FactView & { choices?: string[] }>(t, adminToken, "update_fact", {
      id,
      type: "basic",
    });
    expect(fact).toMatchObject({ type: "basic", back: "Dog" });
    expect(fact.choices).toBeUndefined();
  });

  it("refuses an answer index outside the Choices and Choices on a Basic Fact", async () => {
    const { t, adminToken } = await setup();
    const badIndex = await callTool(t, adminToken, "create_fact", {
      source: SOURCE,
      ...multipleChoice,
      answerIndex: 3,
      tags: ["general"],
    });
    expect(badIndex.isError).toBe(true);
    const basicWithChoices = await callTool(t, adminToken, "create_fact", {
      source: SOURCE,
      type: "basic",
      front: "Q",
      back: "A",
      choices: ["A", "B"],
      answerIndex: 0,
      tags: ["general"],
    });
    expect(basicWithChoices.isError).toBe(true);
  });
});

type ArchiveState = { reason: string; archivedBy: string; archivedAt: number; removeAt: number };
type FullFact = FactView & { source?: typeof SOURCE; archive: ArchiveState | null };
type ArchiveRow = ArchiveState & { id: string; front: string };
type QueueItem = {
  id: string;
  url: string;
  note: string | null;
  status: string;
  factIds: string[];
  error: string | null;
};

async function toolError(t: Test, token: string, name: string, args: Record<string, unknown>): Promise<string> {
  const result = await callTool(t, token, name, args);
  expect(result.isError, name).toBe(true);
  return result.content[0]?.text ?? "";
}

async function addLink(t: Test, userId: string, url: string): Promise<string> {
  const { id } = await t.withIdentity({ subject: userId }).mutation(api.linkQueue.add, { url });
  return id;
}

describe("the Source in the Fact tools", () => {
  const FACT = { type: "basic", front: "Q", back: "A", tags: ["general"] };

  it("refuses create_fact without a source, with a clear error, and saves nothing", async () => {
    const { t, adminToken } = await setup();
    expect(await toolError(t, adminToken, "create_fact", FACT)).toContain("create_fact needs a source");
    expect(await t.run((ctx) => ctx.db.query("facts").collect())).toEqual([]);
  });

  it("applies the Source rules of the app", async () => {
    const { t, adminToken } = await setup();
    const create = (source: Record<string, unknown>) => callTool(t, adminToken, "create_fact", { ...FACT, source });
    expect((await create({ kind: "website", title: "Blog" })).content[0]?.text).toContain(SourceError.UrlRequired);
    expect((await create({ kind: "book", title: " " })).content[0]?.text).toContain(SourceError.EmptyTitle);
    const badUrl = await create({ kind: "website", title: "Blog", url: "javascript:alert(1)" });
    expect(badUrl.content[0]?.text).toContain(SourceError.InvalidUrl);
    expect((await create({ kind: "podcast", title: "Talk" })).isError).toBe(true);
    expect((await create({ kind: "book", title: "x".repeat(501) })).isError).toBe(true);
  });

  it("returns the Source from search_facts and get_fact, and update_fact replaces it", async () => {
    const { t, adminToken } = await setup();
    const id = await createFact(t, adminToken);
    const [found] = await callToolJson<FullFact[]>(t, adminToken, "search_facts", { text: "cat" });
    expect(found?.source).toEqual(SOURCE);
    expect(await callToolJson<FullFact>(t, adminToken, "get_fact", { id })).toMatchObject({
      id,
      tags: ["general"],
      source: SOURCE,
      archive: null,
    });

    const kept = await callToolJson<FullFact>(t, adminToken, "update_fact", { id, back: "A pet" });
    expect(kept.source).toEqual(SOURCE);
    const source = { kind: "youtube", title: "A talk", url: "https://youtu.be/dQw4w9WgXcQ" };
    const changed = await callToolJson<FullFact>(t, adminToken, "update_fact", { id, source });
    expect(changed.source).toEqual(source);
  });
});

describe("the archive tools", () => {
  it("archives a Fact with the reason and the token name, and the app shows them", async () => {
    const { t, adminToken } = await setup();
    const id = await createFact(t, adminToken);

    const fact = await callToolJson<FullFact>(t, adminToken, "archive_fact", { id, reason: " Wrong date " });
    expect(fact).toMatchObject({ id, archive: { reason: "Wrong date", archivedBy: "Test" } });

    expect(await callToolJson<unknown[]>(t, adminToken, "search_facts", { text: "cat" })).toEqual([]);
    expect(await callToolJson<unknown[]>(t, adminToken, "list_due", {})).toEqual([]);
    const { page } = await t
      .withIdentity({ subject: ADMIN })
      .query(api.factArchive.list, { paginationOpts: { numItems: 50, cursor: null } });
    expect(page).toEqual([expect.objectContaining({ id, reason: "Wrong date", archivedBy: "Test" })]);
  });

  it("stores the token ID and name as the caller, and no token or hash", async () => {
    const { t, adminToken } = await setup();
    const id = await createFact(t, adminToken);
    await callToolJson(t, adminToken, "archive_fact", { id, reason: "Old" });

    const { fact, token } = await t.run(async (ctx) => ({
      fact: await ctx.db.query("facts").first(),
      token: await ctx.db
        .query("accessTokens")
        .withIndex("by_userId", (q) => q.eq("userId", ADMIN))
        .unique(),
    }));
    expect(fact?.archivedBy).toEqual({ kind: "accessToken", id: token?._id, name: "Test" });
  });

  it("lists the newest first, applies the limit, and restores a Fact", async () => {
    const { t, adminToken } = await setup();
    const ids: string[] = [];
    for (const front of ["First", "Second"]) {
      const id = await createFact(t, adminToken, { front });
      await callToolJson(t, adminToken, "archive_fact", { id, reason: "Old" });
      ids.push(id);
      vi.advanceTimersByTime(1000);
    }
    const all = await callToolJson<ArchiveRow[]>(t, adminToken, "list_archive", {});
    expect(all.map((row) => row.front)).toEqual(["Second", "First"]);
    expect(await callToolJson<ArchiveRow[]>(t, adminToken, "list_archive", { limit: 1 })).toHaveLength(1);

    const restored = await callToolJson<FullFact>(t, adminToken, "restore_fact", { id: ids[0] });
    expect(restored).toMatchObject({ front: "First", archive: null });
    const left = await callToolJson<ArchiveRow[]>(t, adminToken, "list_archive", {});
    expect(left.map((row) => row.front)).toEqual(["Second"]);
    expect(await callToolJson<unknown[]>(t, adminToken, "list_due", {})).toHaveLength(1);
  });

  it("refuses a bad reason, a bad limit, and a Fact in the wrong state", async () => {
    const { t, adminToken } = await setup();
    const id = await createFact(t, adminToken);
    for (const reason of [undefined, "  ", "x".repeat(501)]) {
      expect((await callTool(t, adminToken, "archive_fact", { id, reason })).isError).toBe(true);
    }
    expect((await callTool(t, adminToken, "list_archive", { limit: 51 })).isError).toBe(true);
    expect((await callTool(t, adminToken, "list_archive", { limit: 0 })).isError).toBe(true);
    expect(await toolError(t, adminToken, "restore_fact", { id })).toContain(ErrorMessage.FactNotArchived);
    await callToolJson(t, adminToken, "archive_fact", { id, reason: "Old" });
    expect(await toolError(t, adminToken, "archive_fact", { id, reason: "Again" })).toContain(
      ErrorMessage.FactArchived,
    );
    expect(await toolError(t, adminToken, "get_fact", { id: "nope" })).toContain(ErrorMessage.FactNotFound);
  });
});

describe("the Link queue tools", () => {
  it("processes a link from queued to done with its Facts", async () => {
    const { t, adminToken } = await setup();
    const id = await addLink(t, ADMIN, "https://example.com/a");
    await addLink(t, ADMIN, "https://example.com/b");

    const queued = await callToolJson<QueueItem[]>(t, adminToken, "list_queue", { status: "queued" });
    expect(queued.map((item) => item.url)).toEqual(["https://example.com/a", "https://example.com/b"]);
    const started = await callToolJson<QueueItem>(t, adminToken, "start_queue_item", { id });
    expect(started).toMatchObject({ id, status: "inProgress" });
    const factId = await createFact(t, adminToken);
    const done = await callToolJson<unknown>(t, adminToken, "finish_queue_item", { id, factIds: [factId] });
    expect(done).toEqual({ id, status: "done" });

    const [item] = await callToolJson<QueueItem[]>(t, adminToken, "list_queue", { status: "done" });
    expect(item).toMatchObject({ id, factIds: [factId] });
    expect(await callToolJson<QueueItem[]>(t, adminToken, "list_queue", { limit: 1 })).toHaveLength(1);
  });

  it("fails a link with an error", async () => {
    const { t, adminToken } = await setup();
    const id = await addLink(t, ADMIN, "https://example.com/a");
    await callToolJson(t, adminToken, "start_queue_item", { id });
    expect(await callToolJson(t, adminToken, "fail_queue_item", { id, error: "No transcript" })).toEqual({
      id,
      status: "failed",
    });
    const [item] = await callToolJson<QueueItem[]>(t, adminToken, "list_queue", { status: "failed" });
    expect(item).toMatchObject({ id, error: "No transcript" });
  });

  it("refuses a value over a limit and a wrong status change", async () => {
    const { t, adminToken } = await setup();
    const id = await addLink(t, ADMIN, "https://example.com/a");
    expect(await toolError(t, adminToken, "finish_queue_item", { id, factIds: [] })).toContain(
      LinkQueueError.NotInProgress,
    );
    expect(await toolError(t, adminToken, "fail_queue_item", { id, error: "x" })).toContain(
      LinkQueueError.NotInProgress,
    );
    expect((await callTool(t, adminToken, "start_queue_item", {})).isError).toBe(true);
    await callToolJson(t, adminToken, "start_queue_item", { id });
    expect(await toolError(t, adminToken, "start_queue_item", { id })).toContain(LinkQueueError.NotQueued);
    const refused: [string, Record<string, unknown>][] = [
      ["list_queue", { limit: 51 }],
      ["list_queue", { status: "nope" }],
      ["finish_queue_item", { id, factIds: Array.from({ length: 201 }, () => "x") }],
      ["fail_queue_item", { id, error: " " }],
      ["fail_queue_item", { id, error: "x".repeat(1001) }],
    ];
    for (const [name, args] of refused) expect((await callTool(t, adminToken, name, args)).isError, name).toBe(true);
    const [item] = await callToolJson<QueueItem[]>(t, adminToken, "list_queue", {});
    expect(item).toMatchObject({ id, status: "inProgress" });
  });
});

describe("a token of another user and the Facts, the Archive and the Link queue", () => {
  async function snapshot(t: Test) {
    return await t.run(async (ctx) => ({
      facts: await ctx.db.query("facts").collect(),
      cards: await ctx.db.query("cards").collect(),
      factTags: await ctx.db.query("factTags").collect(),
      linkQueue: await ctx.db.query("linkQueue").collect(),
    }));
  }

  it("reads nothing and changes nothing", async () => {
    const { t, adminToken, otherAdminToken } = await setup();
    const active = await createFact(t, adminToken);
    const archived = await createFact(t, adminToken, { front: "Archived cat" });
    await callToolJson(t, adminToken, "archive_fact", { id: archived, reason: "Old" });
    const queued = await addLink(t, ADMIN, "https://example.com/queued");
    const started = await addLink(t, ADMIN, "https://example.com/started");
    await callToolJson(t, adminToken, "start_queue_item", { id: started });
    const before = await snapshot(t);

    for (const [name, args] of [
      ["search_facts", { text: "cat" }],
      ["list_archive", {}],
      ["list_queue", {}],
      ["list_queue", { status: "queued" }],
      ["list_queue", { status: "inProgress" }],
    ] as const) {
      expect(await callToolJson(t, otherAdminToken, name, args), name).toEqual([]);
    }

    const factCalls: [string, Record<string, unknown>][] = [
      ["get_fact", { id: active }],
      ["get_fact", { id: archived }],
      ["update_fact", { id: active, source: SOURCE }],
      ["archive_fact", { id: active, reason: "Mine now" }],
      ["restore_fact", { id: archived }],
    ];
    for (const [name, args] of factCalls) {
      expect(await toolError(t, otherAdminToken, name, args)).toContain(ErrorMessage.FactNotFound);
    }
    const queueCalls: [string, Record<string, unknown>][] = [
      ["start_queue_item", { id: queued }],
      ["finish_queue_item", { id: started, factIds: [] }],
      ["fail_queue_item", { id: started, error: "Mine now" }],
    ];
    for (const [name, args] of queueCalls) {
      expect(await toolError(t, otherAdminToken, name, args)).toContain(LinkQueueError.NotFound);
    }

    expect(await snapshot(t)).toEqual(before);
  });

  it("cannot link a Fact of another user to its own link", async () => {
    const { t, adminToken, otherAdminToken } = await setup();
    const factId = await createFact(t, adminToken);
    const id = await addLink(t, OTHER_ADMIN, "https://example.com/a");
    await callToolJson(t, otherAdminToken, "start_queue_item", { id });
    expect(await toolError(t, otherAdminToken, "finish_queue_item", { id, factIds: [factId] })).toContain(
      ErrorMessage.FactNotFound,
    );
    const [item] = await callToolJson<QueueItem[]>(t, otherAdminToken, "list_queue", {});
    expect(item).toMatchObject({ status: "inProgress", factIds: [] });
  });

  it("ignores a userId or a caller in the arguments", async () => {
    const { t, adminToken, otherAdminToken } = await setup();
    const id = await createFact(t, adminToken);
    const claim = { userId: ADMIN, by: { kind: "accessToken", id: "x", name: "Fake" } };
    expect(await callToolJson(t, otherAdminToken, "list_archive", claim)).toEqual([]);
    expect(await toolError(t, otherAdminToken, "archive_fact", { id, reason: "Old", ...claim })).toContain(
      ErrorMessage.FactNotFound,
    );
    const fact = await callToolJson<FullFact>(t, adminToken, "archive_fact", { id, reason: "Old", ...claim });
    expect(fact.archive?.archivedBy).toBe("Test");
  });
});

describe("the caller and secrets", () => {
  it("puts no token and no hash in a log or a tool result", async () => {
    const { t, adminToken } = await setup();
    const id = await createFact(t, adminToken);
    const output: string[] = [];
    const spies = (["info", "log", "warn", "error"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        output.push(args.map(String).join(" "));
      }),
    );
    const results = [
      await callTool(t, adminToken, "archive_fact", { id, reason: "Old" }),
      await callTool(t, adminToken, "archive_fact", { id, reason: "Again" }),
      await callTool(t, adminToken, "list_archive", {}),
    ];
    for (const spy of spies) spy.mockRestore();
    const text = output.join("\n") + JSON.stringify(results);
    expect(output.length).toBeGreaterThan(0);
    expect(text).not.toContain(adminToken);
    expect(text).not.toContain(await hashAccessToken(adminToken));
  });
});
