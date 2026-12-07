// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ErrorMessage, Role } from "./lib";
import { DocumentStatus } from "./library/document";
import { EMBEDDING_CONFIG } from "./library/embed";
import { LIBRARY_MCP_CONFIG } from "./library/mcpTools";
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
  // The HTTP router also loads Better Auth, which needs a valid site URL.
  vi.stubEnv("SITE_URL", "http://localhost:3000");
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
  const { token } = await t
    .withIdentity({ subject: userId })
    .action(api.accessTokens.create, { name: "Test" });
  return token;
}

/** Saves a Document with a text and indexes it, as after a good extraction. */
async function indexedDocument(
  t: Test,
  userId: string,
  text: string
): Promise<Id<"documents">> {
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

async function tagDocument(
  t: Test,
  userId: string,
  documentId: Id<"documents">,
  names: string[]
): Promise<void> {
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

async function post(
  t: Test,
  token: string | null,
  body: unknown
): Promise<Response> {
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

async function callTool(
  t: Test,
  token: string,
  name: string,
  args: Record<string, unknown>
): Promise<ToolResult> {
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

async function callToolJson<T>(
  t: Test,
  token: string,
  name: string,
  args: Record<string, unknown>
): Promise<T> {
  const result = await callTool(t, token, name, args);
  expect(result.isError).toBeFalsy();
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

  it("lists the Library tools", async () => {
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
      "save",
      "get_document",
      "get_section",
    ]);
  });
});

describe("the search tool", () => {
  it("returns the nearest Chunks with the Document title, Section, link, and score", async () => {
    const { t, adminToken } = await setup();
    const documentId = await indexedDocument(t, ADMIN, PETS_TEXT);

    const results = await callToolJson<Record<string, unknown>[]>(
      t,
      adminToken,
      "search",
      { query: "cats", limit: 1 }
    );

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

    const others = await callToolJson<{ name: string }[]>(
      t,
      otherAdminToken,
      "list_tags",
      {}
    );
    expect(others.map((tag) => tag.name)).toEqual(["Secret"]);
  });

  it("returns an empty list for a user with no Tags", async () => {
    const { t, adminToken } = await setup();
    expect(await callToolJson(t, adminToken, "list_tags", {})).toEqual([]);
  });
});

describe("the save tool", () => {
  it("saves a new link, then flags the same link as a duplicate", async () => {
    const { t, adminToken } = await setup();

    const first = await callToolJson<{ documentId: string; duplicate: boolean }>(
      t,
      adminToken,
      "save",
      { link: "https://example.com/article?utm_source=x", note: "Read later" }
    );
    const second = await callToolJson<{ documentId: string; duplicate: boolean }>(
      t,
      adminToken,
      "save",
      { link: "https://example.com/article" }
    );

    expect(first.duplicate).toBe(false);
    expect(second).toEqual({ documentId: first.documentId, duplicate: true });
    const documents = await t.run((ctx) => ctx.db.query("documents").collect());
    expect(documents).toEqual([
      expect.objectContaining({ userId: ADMIN, note: "Read later" }),
    ]);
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

    const document = await callToolJson<Record<string, unknown>>(
      t,
      adminToken,
      "get_document",
      { id: documentId }
    );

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

    const section = await callToolJson<Record<string, unknown>>(
      t,
      adminToken,
      "get_section",
      { id: dogs?._id }
    );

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
        .first()
    );

    const results = await callToolJson<{ documentId: string }[]>(
      t,
      adminToken,
      "search",
      { query: "cats" }
    );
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

    const own = await callToolJson<{ id: string }>(
      t,
      otherAdminToken,
      "get_document",
      { id: otherDocumentId }
    );
    expect(own.id).toBe(otherDocumentId);
  });
});
