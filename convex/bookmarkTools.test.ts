// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { api } from "./_generated/api";
import { hashAccessToken } from "./accessTokens";
import { BOOKMARK_MCP_LIMITS } from "./bookmarks/mcpTools";
import { BOOKMARK_LIMITS, BookmarkError } from "./bookmarks/rules";
import { Role } from "./lib";
import { TagError } from "./library/tag";
import { DAY_MS } from "./review/archive";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const USER = "admin-user";
const OTHER_USER = "other-admin-user";
const NOW = Date.UTC(2026, 11, 26, 12);
const SITE_URL = "https://test.convex.site";
const PAGE = { paginationOpts: { numItems: 100, cursor: null } };
const LINK = "https://example.com/a";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubEnv("CONVEX_SITE_URL", SITE_URL);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const newTest = () => convexTest(schema, modules);
type Test = ReturnType<typeof newTest>;
type Args = Record<string, unknown>;

const responseSchema = z.object({
  result: z.object({
    isError: z.boolean().optional(),
    content: z.array(z.object({ text: z.string() })).min(1),
  }),
});
const bookmarkSchema = z.object({
  id: z.string(),
  url: z.string(),
  title: z.string(),
  folder: z.array(z.string()),
  tags: z.array(z.string()),
});
const addSchema = bookmarkSchema.extend({ status: z.string(), duplicate: z.boolean() });
const searchSchema = z.object({ bookmarks: z.array(bookmarkSchema), more: z.boolean() });
const foldersSchema = z.object({
  folders: z.array(z.object({ folder: z.array(z.string()), count: z.number() })),
  more: z.boolean(),
});
const moveSchema = z.object({
  folder: z.array(z.string()),
  moved: z.array(z.object({ id: z.string(), title: z.string(), url: z.string(), folderBefore: z.array(z.string()) })),
  unchangedCount: z.number(),
});
const deleteSchema = z.object({ ids: z.array(z.string()), removeAt: z.number() });

function post(t: Test, token: string, name: string, args: Args) {
  return t.fetch("/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
}

function client(t: Test, token: string) {
  const callTool = async (name: string, args: Args) => {
    const { result } = responseSchema.parse(await (await post(t, token, name, args)).json());
    return { isError: result.isError ?? false, text: result.content[0]?.text ?? "" };
  };
  const call = async <T>(shape: z.ZodType<T>, name: string, args: Args): Promise<T> => {
    const result = await callTool(name, args);
    expect(result.isError, result.text).toBe(false);
    return shape.parse(JSON.parse(result.text));
  };
  const fail = async (name: string, args: Args): Promise<string> => {
    const result = await callTool(name, args);
    expect(result.isError, result.text).toBe(true);
    return result.text;
  };
  const add = (url: string, fields: Args = {}) => call(addSchema, "add_bookmark", { url, ...fields });
  return { call, fail, add };
}

async function accessToken(t: Test, userId: string, name: string) {
  return await t.withIdentity({ subject: userId }).action(api.accessTokens.create, { name });
}

async function setup() {
  const t = newTest();
  await t.run(async (ctx) => {
    await ctx.db.insert("userRoles", { userId: USER, role: Role.Admin });
    await ctx.db.insert("userRoles", { userId: OTHER_USER, role: Role.Admin });
  });
  const { id: tokenId, token } = await accessToken(t, USER, "Laptop agent");
  const other = client(t, (await accessToken(t, OTHER_USER, "Other agent")).token);
  return { t, tokenId, token, owner: t.withIdentity({ subject: USER }), agent: client(t, token), other };
}

async function connectedClient(t: Test, name: string) {
  const token = "connected-client-token";
  const tokenHash = await hashAccessToken(token);
  const grantId = await t.run(async (ctx) => {
    await ctx.db.insert("oauthClients", { clientId: "client-1", name, redirectUris: [] });
    const id = await ctx.db.insert("oauthGrants", {
      userId: USER,
      clientId: "client-1",
      resource: `${SITE_URL}/mcp`,
      scope: "mcp",
    });
    await ctx.db.insert("oauthTokens", { grantId: id, kind: "access", tokenHash, expiresAt: NOW + DAY_MS });
    return id;
  });
  return { grantId, agent: client(t, token) };
}

function snapshot(t: Test) {
  return t.run(async (ctx) => ({
    bookmarks: await ctx.db.query("bookmarks").collect(),
    history: await ctx.db.query("bookmarkHistory").collect(),
  }));
}

async function insertFolders(t: Test, count: number) {
  await t.run(async (ctx) => {
    for (let index = 0; index < count; index++) {
      const url = `https://example.com/${index}`;
      await ctx.db.insert("bookmarks", {
        userId: USER,
        url,
        urlKey: url,
        title: url,
        folder: [`Folder ${String(index).padStart(4, "0")}`],
        searchText: url,
      });
    }
  });
}

describe("add_bookmark", () => {
  it("adds a Bookmark with a title, a folder and Tags", async () => {
    const { agent } = await setup();
    const added = await agent.add(LINK, { title: "An article", folder: ["Work", "AI"], tags: ["rag"] });
    expect(added).toMatchObject({
      status: "added",
      duplicate: false,
      url: LINK,
      title: "An article",
      folder: ["Work", "AI"],
      tags: ["rag"],
    });
  });

  it("says that a link is a duplicate and keeps the old Bookmark", async () => {
    const { t, agent } = await setup();
    const first = await agent.add(LINK, { title: "Old", folder: ["Work"] });
    const before = await snapshot(t);
    const second = await agent.add(LINK, { title: "New", folder: ["Home"] });
    expect(second).toMatchObject({
      id: first.id,
      status: "duplicate",
      duplicate: true,
      title: "Old",
      folder: ["Work"],
    });
    expect(await snapshot(t)).toEqual(before);
  });

  it("says that a link came back from the Archive", async () => {
    const { agent } = await setup();
    const { id } = await agent.add(LINK, { title: "Old" });
    await agent.call(deleteSchema, "delete_bookmarks", { ids: [id] });
    expect(await agent.add(LINK, { title: "New" })).toMatchObject({
      id,
      status: "restored",
      duplicate: true,
      title: "Old",
    });
  });

  it("refuses bad input with a clear error", async () => {
    const { t, agent } = await setup();
    expect(await agent.fail("add_bookmark", { url: "javascript:alert(1)" })).toContain(BookmarkError.InvalidLink);
    expect(await agent.fail("add_bookmark", { url: LINK, tags: ["AI", "ai"] })).toContain(TagError.RepeatedTag);
    await agent.fail("add_bookmark", { url: LINK, tags: ["1", "2", "3", "4", "5", "6"] });
    await agent.fail("add_bookmark", { url: LINK, folder: Array(BOOKMARK_LIMITS.folderDepth + 1).fill("a") });
    expect(await snapshot(t)).toEqual({ bookmarks: [], history: [] });
  });
});

describe("search_bookmarks", () => {
  it("finds Bookmarks by text, folder and Tag, and leaves out the Archive", async () => {
    const { agent } = await setup();
    const cats = await agent.add("https://example.com/1", { title: "Cats", folder: ["Pets"], tags: ["Animals"] });
    const dogs = await agent.add("https://example.com/2", { title: "Dogs", folder: ["Pets", "Big"] });
    const gone = await agent.add("https://example.com/3", { title: "Cats again", folder: ["Pets"] });
    await agent.call(deleteSchema, "delete_bookmarks", { ids: [gone.id] });
    const find = async (args: Args) => {
      const { bookmarks } = await agent.call(searchSchema, "search_bookmarks", args);
      return bookmarks.map((bookmark) => bookmark.id).sort();
    };

    expect(await find({ text: "cats" })).toEqual([cats.id]);
    expect(await find({ tag: "animals" })).toEqual([cats.id]);
    expect(await find({ folder: ["Pets"] })).toEqual([cats.id, dogs.id].sort());
    expect(await find({ folder: ["Pets"], includeSubfolders: false })).toEqual([cats.id]);
    expect(await find({})).toEqual([cats.id, dogs.id].sort());
  });

  it("uses the default limit and refuses a limit above the maximum", async () => {
    const { t, agent } = await setup();
    await insertFolders(t, BOOKMARK_MCP_LIMITS.defaultSearchResults + 1);
    const result = await agent.call(searchSchema, "search_bookmarks", {});
    expect(result.bookmarks).toHaveLength(BOOKMARK_MCP_LIMITS.defaultSearchResults);
    expect(result.more).toBe(true);
    await agent.fail("search_bookmarks", { limit: BOOKMARK_LIMITS.searchResults + 1 });
  });
});

describe("list_bookmark_folders", () => {
  it("counts the Bookmarks of each folder", async () => {
    const { agent } = await setup();
    await agent.add("https://example.com/1", { folder: ["Work"] });
    await agent.add("https://example.com/2", { folder: ["Work"] });
    await agent.add("https://example.com/3", { folder: ["Work", "AI"] });
    await agent.add("https://example.com/4");
    expect(await agent.call(foldersSchema, "list_bookmark_folders", {})).toEqual({
      folders: [
        { folder: [], count: 1 },
        { folder: ["Work"], count: 2 },
        { folder: ["Work", "AI"], count: 1 },
      ],
      more: false,
    });
  });

  it("returns 500 folders at most and says that there are more", async () => {
    const { t, agent } = await setup();
    await insertFolders(t, BOOKMARK_MCP_LIMITS.folders + 1);
    const result = await agent.call(foldersSchema, "list_bookmark_folders", {});
    expect(result.folders).toHaveLength(BOOKMARK_MCP_LIMITS.folders);
    expect(result.more).toBe(true);
  });
});

describe("move_bookmarks and delete_bookmarks", () => {
  it("moves Bookmarks and returns the old folders", async () => {
    const { agent } = await setup();
    const first = await agent.add("https://example.com/1", { folder: ["Old"] });
    const second = await agent.add("https://example.com/2", { folder: ["New"] });
    const result = await agent.call(moveSchema, "move_bookmarks", { ids: [first.id, second.id], folder: ["New"] });
    expect(result).toMatchObject({
      folder: ["New"],
      moved: [{ id: first.id, folderBefore: ["Old"] }],
      unchangedCount: 1,
    });
  });

  it("moves a deleted Bookmark to the Archive, and the owner can restore it", async () => {
    const { owner, agent, tokenId } = await setup();
    const { id } = await agent.add(LINK, { folder: ["Work"] });
    const { ids, removeAt } = await agent.call(deleteSchema, "delete_bookmarks", { ids: [id] });
    expect(ids).toEqual([id]);
    expect(Math.floor((removeAt - NOW) / DAY_MS)).toBe(BOOKMARK_LIMITS.archiveDays);

    const { page } = await owner.query(api.bookmarks.queries.listArchived, PAGE);
    expect(page).toMatchObject([
      { id, removeAt, archivedBy: { kind: "accessToken", id: tokenId, name: "Laptop agent" } },
    ]);
    await owner.mutation(api.bookmarks.mutations.restore, { ids: page.map((bookmark) => bookmark.id) });
    const { bookmarks } = await agent.call(searchSchema, "search_bookmarks", {});
    expect(bookmarks).toMatchObject([{ id, folder: ["Work"] }]);
  });

  it("changes nothing when one ID is unknown, or when the count of IDs is out of the limits", async () => {
    const { t, agent } = await setup();
    const { id } = await agent.add(LINK);
    const before = await snapshot(t);
    const tooMany = Array(BOOKMARK_LIMITS.idsPerCall + 1).fill(id);
    for (const [name, fields] of [
      ["move_bookmarks", { folder: ["New"] }],
      ["delete_bookmarks", {}],
    ] as const) {
      expect(await agent.fail(name, { ids: [id, "unknown"], ...fields })).toContain(BookmarkError.NotFound);
      await agent.fail(name, { ids: [], ...fields });
      await agent.fail(name, { ids: tooMany, ...fields });
    }
    expect(await snapshot(t)).toEqual(before);
  });
});

describe("the actor in the history", () => {
  async function changeAll(agent: ReturnType<typeof client>) {
    const extra = { caller: { kind: "owner" }, actor: { kind: "owner" }, userId: OTHER_USER };
    const { id } = await agent.add(LINK, extra);
    await agent.call(moveSchema, "move_bookmarks", { ids: [id], folder: ["New"], ...extra });
    await agent.call(deleteSchema, "delete_bookmarks", { ids: [id], ...extra });
  }

  it("is the Access token, also when the input names a different actor and user", async () => {
    const { t, agent, tokenId } = await setup();
    await changeAll(agent);
    const actor = { kind: "accessToken", id: tokenId, name: "Laptop agent" };
    expect((await snapshot(t)).history).toMatchObject([
      { userId: USER, action: "add", actor },
      { userId: USER, action: "move", actor },
      { userId: USER, action: "delete", actor },
    ]);
  });

  it("is the Connected client", async () => {
    const { t } = await setup();
    const { agent, grantId } = await connectedClient(t, "Claude");
    await changeAll(agent);
    const actor = { kind: "oauthGrant", id: grantId, clientName: "Claude" };
    expect((await snapshot(t)).history).toMatchObject([
      { userId: USER, action: "add", actor },
      { userId: USER, action: "move", actor },
      { userId: USER, action: "delete", actor },
    ]);
  });
});

describe("permissions", () => {
  it("shows nothing to a second user and lets this user change nothing", async () => {
    const { t, agent, other } = await setup();
    const { id } = await agent.add(LINK, { title: "Private", folder: ["Work"], tags: ["rag"] });
    const own = await other.add("https://example.com/own");
    const before = await snapshot(t);

    for (const args of [{ text: "private" }, { tag: "rag" }, { folder: ["Work"] }]) {
      expect(await other.call(searchSchema, "search_bookmarks", args)).toEqual({ bookmarks: [], more: false });
    }
    expect((await other.call(foldersSchema, "list_bookmark_folders", {})).folders).toEqual([{ folder: [], count: 1 }]);
    const ids = [own.id, id];
    expect(await other.fail("move_bookmarks", { ids, folder: ["Mine"] })).toContain(BookmarkError.NotFound);
    expect(await other.fail("delete_bookmarks", { ids })).toContain(BookmarkError.NotFound);
    expect(await snapshot(t)).toEqual(before);
  });

  it("refuses each tool for a user who is no longer an admin", async () => {
    const { t, token, agent } = await setup();
    const { id } = await agent.add(LINK);
    const before = await snapshot(t);
    await t.run(async (ctx) => {
      for (const role of await ctx.db.query("userRoles").collect()) await ctx.db.delete(role._id);
    });
    const calls: [string, Args][] = [
      ["search_bookmarks", {}],
      ["list_bookmark_folders", {}],
      ["add_bookmark", { url: "https://example.com/b" }],
      ["move_bookmarks", { ids: [id], folder: ["New"] }],
      ["delete_bookmarks", { ids: [id] }],
    ];
    for (const [name, args] of calls) expect((await post(t, token, name, args)).status, name).toBe(403);
    expect(await snapshot(t)).toEqual(before);
  });
});
