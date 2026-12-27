// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { hashAccessToken } from "./accessTokens";
import { BOOKMARK_LIMITS, BookmarkError } from "./bookmarks/rules";
import { ErrorMessage, Role } from "./lib";
import { TagError } from "./library/tag";
import { DAY_MS } from "./review/archive";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const ADMIN = "admin-user";
const OTHER_ADMIN = "other-admin-user";
const NOW = Date.UTC(2026, 11, 26, 12);
const RESOURCE = "https://test.convex.site/mcp";
const PAGE = { paginationOpts: { numItems: 100, cursor: null } };
const LINK = "https://example.com/a";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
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
  };
}

type Setup = Awaited<ReturnType<typeof setup>>;
type User = Setup["admin"];

async function add(user: User, url = LINK, fields: { title?: string; folder?: string[]; tags?: string[] } = {}) {
  return (await user.mutation(api.bookmarks.mutations.add, { url, ...fields })).bookmark.id;
}

async function history(user: User) {
  return (await user.query(api.bookmarks.history.list, PAGE)).page;
}

async function listed(user: User) {
  return (await user.query(api.bookmarks.queries.list, PAGE)).page;
}

async function archived(user: User) {
  return (await user.query(api.bookmarks.queries.listArchived, PAGE)).page;
}

async function totals(t: Setup["t"], userId = ADMIN) {
  const row = await t.run((ctx) =>
    ctx.db
      .query("bookmarkTotals")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique(),
  );
  return row && { bookmarks: row.bookmarks, history: row.history };
}

async function setTotals(t: Setup["t"], change: { bookmarks?: number; history?: number }) {
  await t.run(async (ctx) => {
    const row = await ctx.db.query("bookmarkTotals").first();
    if (row) await ctx.db.patch(row._id, change);
    else await ctx.db.insert("bookmarkTotals", { userId: ADMIN, bookmarks: 0, history: 0, ...change });
  });
}

async function accessTokenCaller({ t, admin }: Setup, name: string) {
  const { id, token } = await admin.action(api.accessTokens.create, { name });
  const check = await t.mutation(internal.accessTokens.authenticateAndRecordUse, {
    tokenHash: await hashAccessToken(token),
  });
  if (check.status !== "valid") throw new Error("The token is not valid");
  return { id, userId: check.userId, caller: check.caller };
}

async function connectedClientCaller({ t }: Setup, name: string) {
  const tokenHash = "oauth-token-hash";
  await t.run(async (ctx) => {
    await ctx.db.insert("oauthClients", { clientId: "client-1", name, redirectUris: [] });
    const grantId = await ctx.db.insert("oauthGrants", {
      userId: ADMIN,
      clientId: "client-1",
      resource: RESOURCE,
      scope: "mcp",
    });
    await ctx.db.insert("oauthTokens", { grantId, kind: "access", tokenHash, expiresAt: NOW + DAY_MS });
  });
  const check = await t.mutation(internal.oauth.store.authenticate, { tokenHash, resource: RESOURCE });
  if (check.status !== "valid") throw new Error("The grant is not valid");
  return { userId: check.userId, caller: check.caller };
}

describe("each change", () => {
  it("adds a Bookmark and writes one history entry", async () => {
    const { t, admin } = await setup();
    const result = await admin.mutation(api.bookmarks.mutations.add, {
      url: "https://me:secret@example.com/a?utm_source=x",
      title: "  An\narticle ",
      folder: ["Work", "AI"],
      tags: ["rag"],
    });

    expect(result.status).toBe("added");
    expect(result.bookmark).toMatchObject({
      url: "https://example.com/a?utm_source=x",
      title: "An article",
      folder: ["Work", "AI"],
      tags: ["rag"],
    });
    expect(await history(admin)).toEqual([
      {
        id: expect.any(String),
        at: NOW,
        action: "add",
        actor: { kind: "owner" },
        bookmarkId: result.bookmark.id,
        title: "An article",
        url: "https://example.com/a?utm_source=x",
        folderBefore: null,
        folderAfter: ["Work", "AI"],
        count: 1,
        importCounts: null,
      },
    ]);
    expect(await totals(t)).toEqual({ bookmarks: 1, history: 1 });
  });

  it("uses the link as the title when there is no title", async () => {
    const { admin } = await setup();
    await add(admin);
    expect((await listed(admin))[0]?.title).toBe(LINK);
  });

  it("edits the link, the title and the Tags, and writes no entry when nothing changes", async () => {
    const { admin } = await setup();
    const id = await add(admin, LINK, { title: "Old", tags: ["rag"] });

    const edited = await admin.mutation(api.bookmarks.mutations.edit, {
      id,
      url: "https://example.com/b",
      title: "New",
      tags: [],
    });
    expect(edited).toMatchObject({ id, url: "https://example.com/b", title: "New", tags: [] });
    await admin.mutation(api.bookmarks.mutations.edit, { id, title: "New", tags: [] });
    await admin.mutation(api.bookmarks.mutations.edit, { id, tags: ["search"] });

    const entries = await history(admin);
    expect(entries.map((entry) => entry.action)).toEqual(["edit", "edit", "add"]);
    expect(entries[1]).toMatchObject({ title: "New", url: "https://example.com/b", bookmarkId: id });
    const found = await admin.query(api.bookmarks.queries.search, { text: "new", limit: 10 });
    expect(found.bookmarks.map((bookmark) => bookmark.id)).toEqual([id]);
  });

  it("saves the fields and the folder of one edit together, with one entry for each kind of change", async () => {
    const { admin } = await setup();
    const id = await add(admin, LINK, { title: "Old", folder: ["Work"] });
    const view = await admin.mutation(api.bookmarks.mutations.edit, { id, title: "New", folder: ["Home"] });
    expect(view).toMatchObject({ title: "New", folder: ["Home"] });
    expect(await history(admin)).toMatchObject([
      { action: "move", actor: { kind: "owner" }, title: "New", folderBefore: ["Work"], folderAfter: ["Home"] },
      { action: "edit", actor: { kind: "owner" }, title: "New", folderBefore: ["Work"], folderAfter: ["Work"] },
      { action: "add" },
    ]);

    await admin.mutation(api.bookmarks.mutations.edit, { id, title: "New", folder: ["Home"] });
    expect(await history(admin)).toHaveLength(3);
    await admin.mutation(api.bookmarks.mutations.edit, { id, title: "New", folder: [] });
    expect((await history(admin))[0]).toMatchObject({ action: "move", folderBefore: ["Home"], folderAfter: [] });
    expect(await history(admin)).toHaveLength(4);
  });

  it("saves nothing of an edit when its folder is refused", async () => {
    const { admin } = await setup();
    const id = await add(admin, LINK, { title: "Old", folder: ["Work"], tags: ["rag"] });
    const tooDeep = Array.from({ length: BOOKMARK_LIMITS.folderDepth + 1 }, (_, level) => `Level ${level}`);
    await expect(
      admin.mutation(api.bookmarks.mutations.edit, { id, title: "New", tags: ["ai"], folder: tooDeep }),
    ).rejects.toThrow(BookmarkError.FolderTooDeep);
    expect(await listed(admin)).toMatchObject([{ title: "Old", folder: ["Work"], tags: ["rag"] }]);
    expect(await history(admin)).toHaveLength(1);
  });

  it("moves many Bookmarks with one entry for each Bookmark that moves", async () => {
    const { admin } = await setup();
    const first = await add(admin, "https://example.com/1", { folder: ["Old"] });
    const second = await add(admin, "https://example.com/2", { folder: ["New"] });

    const result = await admin.mutation(api.bookmarks.mutations.move, { ids: [first, second], folder: ["New"] });

    expect(result.moved.map((bookmark) => bookmark.id)).toEqual([first]);
    expect(result.unchangedCount).toBe(1);
    const moves = (await history(admin)).filter((entry) => entry.action === "move");
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ bookmarkId: first, folderBefore: ["Old"], folderAfter: ["New"] });
  });

  it("deletes to the Archive and restores", async () => {
    const { t, admin } = await setup();
    const id = await add(admin, LINK, { folder: ["Work"], tags: ["rag"] });

    const deleted = await admin.mutation(api.bookmarks.mutations.remove, { ids: [id] });
    const archivedAt = (await archived(admin))[0]!.archivedAt;
    expect(deleted).toEqual({ ids: [id], removeAt: archivedAt + 30 * DAY_MS });
    expect(await listed(admin)).toEqual([]);
    expect(await archived(admin)).toMatchObject([{ id, archivedBy: { kind: "owner" }, removeAt: deleted.removeAt }]);
    expect((await admin.query(api.bookmarks.queries.search, { text: "example", limit: 10 })).bookmarks).toEqual([]);
    expect((await admin.query(api.bookmarks.queries.search, { tag: "rag", limit: 10 })).bookmarks).toEqual([]);
    expect((await admin.query(api.bookmarks.queries.folders, {})).folders).toEqual([]);
    expect((await totals(t))?.bookmarks).toBe(1);

    await admin.mutation(api.bookmarks.mutations.restore, { ids: [id] });
    expect(await listed(admin)).toMatchObject([{ id, folder: ["Work"], tags: ["rag"] }]);
    expect(await archived(admin)).toEqual([]);
    expect(await history(admin)).toMatchObject([
      { action: "restore", folderBefore: null, folderAfter: ["Work"] },
      { action: "delete", folderBefore: ["Work"], folderAfter: null },
      { action: "add" },
    ]);
  });

  it("refuses to edit, move or delete a Bookmark in the Archive, and to restore a live one", async () => {
    const { admin } = await setup();
    const id = await add(admin);
    await expect(admin.mutation(api.bookmarks.mutations.restore, { ids: [id] })).rejects.toThrow(
      BookmarkError.NotArchived,
    );
    await admin.mutation(api.bookmarks.mutations.remove, { ids: [id] });
    await expect(admin.mutation(api.bookmarks.mutations.edit, { id, title: "X" })).rejects.toThrow(
      BookmarkError.Archived,
    );
    await expect(admin.mutation(api.bookmarks.mutations.move, { ids: [id], folder: [] })).rejects.toThrow(
      BookmarkError.Archived,
    );
    await expect(admin.mutation(api.bookmarks.mutations.remove, { ids: [id] })).rejects.toThrow(BookmarkError.Archived);
  });
});

describe("the actor", () => {
  it("is the owner, an Access token or a Connected client, and keeps the name after a revoke", async () => {
    const context = await setup();
    const { t, admin } = context;
    const token = await accessTokenCaller(context, "Claude Code");
    const client = await connectedClientCaller(context, "Owner");

    const id = await add(admin, LINK, { folder: ["Work"] });
    await t.mutation(internal.bookmarks.mutations.moveForUser, {
      userId: token.userId,
      caller: token.caller,
      ids: [id],
      folder: ["AI"],
    });
    await t.mutation(internal.bookmarks.mutations.removeForUser, {
      userId: client.userId,
      caller: client.caller,
      ids: [id],
    });
    await admin.mutation(api.accessTokens.revoke, { id: token.id });
    const grant = await t.run((ctx) => ctx.db.query("oauthGrants").first());
    await admin.mutation(api.oauth.consent.revokeGrant, { grantId: grant!._id });

    expect((await history(admin)).map((entry) => [entry.action, entry.actor])).toEqual([
      ["delete", { kind: "oauthGrant", id: grant!._id, clientName: "Owner" }],
      ["move", { kind: "accessToken", id: token.id, name: "Claude Code" }],
      ["add", { kind: "owner" }],
    ]);
    expect((await archived(admin))[0]?.archivedBy).toEqual(client.caller);
  });

  it("cannot come from an argument of a public function", async () => {
    const { admin } = await setup();
    const forged = { url: LINK, caller: { kind: "accessToken", id: "x", name: "Agent" } };
    await expect(admin.mutation(api.bookmarks.mutations.add, forged)).rejects.toThrow();
    expect(await listed(admin)).toEqual([]);
  });
});

describe("a second user", () => {
  it("cannot read a Bookmark or a history entry", async () => {
    const { admin, otherAdmin } = await setup();
    const id = await add(admin, LINK, { folder: ["Work"], tags: ["rag"] });
    await add(admin, "https://example.com/b");
    await admin.mutation(api.bookmarks.mutations.remove, { ids: [id] });

    expect(await listed(otherAdmin)).toEqual([]);
    expect(await archived(otherAdmin)).toEqual([]);
    expect(await history(otherAdmin)).toEqual([]);
    expect((await otherAdmin.query(api.bookmarks.queries.folders, {})).folders).toEqual([]);
    for (const filter of [{ text: "example" }, { tag: "rag" }, {}]) {
      expect((await otherAdmin.query(api.bookmarks.queries.search, { ...filter, limit: 10 })).bookmarks).toEqual([]);
    }
  });

  it("cannot change a Bookmark, also in a call with an own Bookmark", async () => {
    const context = await setup();
    const { t, admin, otherAdmin } = context;
    const { caller } = await accessTokenCaller(context, "Agent");
    const id = await add(admin, LINK, { folder: ["Work"] });
    const own = await add(otherAdmin, LINK, { folder: ["Mine"] });
    const ids = [own, id];
    const mutations = api.bookmarks.mutations;

    const attempts = [
      otherAdmin.mutation(mutations.edit, { id, title: "X" }),
      otherAdmin.mutation(mutations.move, { ids, folder: [] }),
      otherAdmin.mutation(mutations.remove, { ids }),
      otherAdmin.mutation(mutations.restore, { ids: [id] }),
      t.mutation(internal.bookmarks.mutations.moveForUser, { userId: OTHER_ADMIN, caller, ids, folder: [] }),
      t.mutation(internal.bookmarks.mutations.removeForUser, { userId: OTHER_ADMIN, caller, ids }),
      t.mutation(internal.bookmarks.mutations.removeForUser, { userId: OTHER_ADMIN, caller, ids: ["unknown"] }),
    ];
    for (const attempt of attempts) await expect(attempt).rejects.toThrow(BookmarkError.NotFound);

    expect(await listed(admin)).toMatchObject([{ id, folder: ["Work"] }]);
    expect(await listed(otherAdmin)).toMatchObject([{ id: own, folder: ["Mine"] }]);
    expect((await history(otherAdmin)).map((entry) => entry.action)).toEqual(["add"]);
  });

  it("cannot continue an import of the first user", async () => {
    const { admin, otherAdmin } = await setup();
    const { importId } = await admin.mutation(api.bookmarks.imports.importBatch, { items: [] });
    await expect(otherAdmin.mutation(api.bookmarks.imports.importBatch, { importId, items: [] })).rejects.toThrow(
      BookmarkError.ImportNotFound,
    );
  });

  it("needs the admin Role", async () => {
    const { t } = await setup();
    const member = t.withIdentity({ subject: "member-user" });
    await expect(add(member)).rejects.toThrow(ErrorMessage.NotAuthorized);
  });
});

describe("the duplicate key", () => {
  it("makes one Bookmark for one page, and two for two fragments", async () => {
    const { admin } = await setup();
    const first = await admin.mutation(api.bookmarks.mutations.add, { url: "https://app.example.com/#/one" });
    const same = await admin.mutation(api.bookmarks.mutations.add, {
      url: "https://app.example.com/?utm_source=mail#/one",
    });
    const second = await admin.mutation(api.bookmarks.mutations.add, { url: "https://app.example.com/#/two" });

    expect(same).toMatchObject({ status: "duplicate", bookmark: { id: first.bookmark.id } });
    expect(second.status).toBe("added");
    expect(await listed(admin)).toHaveLength(2);
    expect(await history(admin)).toHaveLength(2);
  });

  it("restores a Bookmark from the Archive when the user adds its link", async () => {
    const { admin } = await setup();
    const id = await add(admin, LINK, { title: "Kept", folder: ["Work"] });
    await admin.mutation(api.bookmarks.mutations.remove, { ids: [id] });

    const result = await admin.mutation(api.bookmarks.mutations.add, { url: LINK, title: "Other" });
    expect(result).toMatchObject({ status: "restored", bookmark: { id, title: "Kept", folder: ["Work"] } });
    expect((await history(admin))[0]?.action).toBe("restore");
  });

  it("refuses an edit to the link of a second Bookmark", async () => {
    const { admin } = await setup();
    const id = await add(admin, "https://example.com/1");
    const second = await add(admin, "https://example.com/2");
    const edit = () => admin.mutation(api.bookmarks.mutations.edit, { id, url: "https://example.com/2/" });

    await expect(edit()).rejects.toThrow(BookmarkError.LinkInUse);
    await admin.mutation(api.bookmarks.mutations.remove, { ids: [second] });
    await expect(edit()).rejects.toThrow(BookmarkError.LinkInArchive);
  });
});

describe("links and limits", () => {
  it.each(["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "not a link"])(
    "refuses %s in an add, an edit and an import",
    async (url) => {
      const { admin } = await setup();
      const id = await add(admin);
      await expect(add(admin, url)).rejects.toThrow(BookmarkError.InvalidLink);
      await expect(admin.mutation(api.bookmarks.mutations.edit, { id, url })).rejects.toThrow(
        BookmarkError.InvalidLink,
      );
      const { counts } = await admin.mutation(api.bookmarks.imports.importBatch, {
        items: [{ url, title: "Bad", folder: [] }],
      });
      expect(counts).toEqual({ added: 0, duplicate: 0, archived: 0, refused: 1 });
      expect(await listed(admin)).toHaveLength(1);
    },
  );

  it("holds the limits of the link, the title, the folder and the Tags", async () => {
    const { admin } = await setup();
    const linkOf = (length: number) => LINK.padEnd(length, "x");
    const names = (count: number) => Array.from({ length: count }, (_, index) => `n${index}`);

    await add(admin, linkOf(BOOKMARK_LIMITS.urlLength), {
      title: "t".repeat(BOOKMARK_LIMITS.titleLength),
      folder: names(BOOKMARK_LIMITS.folderDepth).map((name) => name.padEnd(BOOKMARK_LIMITS.folderNameLength, "f")),
      tags: names(BOOKMARK_LIMITS.tags),
    });
    await expect(add(admin, linkOf(BOOKMARK_LIMITS.urlLength + 1))).rejects.toThrow(BookmarkError.LinkTooLong);
    await expect(add(admin, LINK, { title: "t".repeat(BOOKMARK_LIMITS.titleLength + 1) })).rejects.toThrow(
      BookmarkError.TitleTooLong,
    );
    await expect(add(admin, LINK, { folder: names(BOOKMARK_LIMITS.folderDepth + 1) })).rejects.toThrow(
      BookmarkError.FolderTooDeep,
    );
    await expect(add(admin, LINK, { folder: ["f".repeat(BOOKMARK_LIMITS.folderNameLength + 1)] })).rejects.toThrow(
      BookmarkError.FolderNameTooLong,
    );
    await expect(add(admin, LINK, { folder: ["Work", " "] })).rejects.toThrow(BookmarkError.FolderNameRequired);
    await expect(add(admin, LINK, { tags: names(BOOKMARK_LIMITS.tags + 1) })).rejects.toThrow(TagError.TooManyTags);
    expect(await listed(admin)).toHaveLength(1);
  });

  it("holds the limit of Bookmarks for one user, with the Archive", async () => {
    const { t, admin } = await setup();
    await setTotals(t, { bookmarks: BOOKMARK_LIMITS.perUser - 1 });
    const id = await add(admin, "https://example.com/last");
    await admin.mutation(api.bookmarks.mutations.remove, { ids: [id] });
    await expect(add(admin)).rejects.toThrow(BookmarkError.TooManyBookmarks);
  });

  it("holds the limit of IDs in one move, delete or restore", async () => {
    const { admin } = await setup();
    const id = await add(admin);
    const tooMany = Array.from({ length: BOOKMARK_LIMITS.idsPerCall + 1 }, () => id);
    const mutations = api.bookmarks.mutations;
    await expect(admin.mutation(mutations.move, { ids: tooMany, folder: [] })).rejects.toThrow(
      BookmarkError.TooManyIds,
    );
    await expect(admin.mutation(mutations.remove, { ids: tooMany })).rejects.toThrow(BookmarkError.TooManyIds);
    await expect(admin.mutation(mutations.restore, { ids: tooMany })).rejects.toThrow(BookmarkError.TooManyIds);
    await expect(admin.mutation(mutations.remove, { ids: [] })).rejects.toThrow(BookmarkError.NoIds);
  });

  it("deletes the oldest history entry when the history is full", async () => {
    const { t, admin } = await setup();
    await add(admin, "https://example.com/1", { title: "Oldest" });
    vi.setSystemTime(NOW + 1000);
    await add(admin, "https://example.com/2", { title: "Second" });
    await setTotals(t, { history: BOOKMARK_LIMITS.historyPerUser });
    vi.setSystemTime(NOW + 2000);
    await add(admin, "https://example.com/3", { title: "Newest" });

    expect((await history(admin)).map((entry) => entry.title)).toEqual(["Newest", "Second"]);
    expect((await totals(t))?.history).toBe(BOOKMARK_LIMITS.historyPerUser);
  });
});

describe("import", () => {
  it("makes one history entry for all batches, and cuts long titles and folders", async () => {
    const { t, admin } = await setup();
    await add(admin, "https://example.com/live");
    const gone = await add(admin, "https://example.com/gone");
    await admin.mutation(api.bookmarks.mutations.remove, { ids: [gone] });

    const first = await admin.mutation(api.bookmarks.imports.importBatch, {
      items: [
        { url: "https://example.com/new", title: `${"t".repeat(499)}😀`, folder: ["", ..."abcdefghijkl"] },
        { url: "https://example.com/live", title: "Live", folder: [] },
        { url: "https://example.com/gone", title: "Gone", folder: [] },
      ],
    });
    const second = await admin.mutation(api.bookmarks.imports.importBatch, {
      importId: first.importId,
      items: [
        { url: "https://example.com/new", title: "Again", folder: [] },
        { url: "https://example.com/new2", title: "", folder: [] },
      ],
    });

    const importCounts = { added: 2, duplicate: 2, archived: 1, refused: 0 };
    expect(second).toEqual({ importId: first.importId, counts: importCounts });
    const imports = (await history(admin)).filter((entry) => entry.action === "import");
    expect(imports).toMatchObject([{ actor: { kind: "owner" }, count: 2, importCounts }]);
    const added = (await listed(admin)).find((bookmark) => bookmark.url === "https://example.com/new");
    expect(added).toMatchObject({ title: "t".repeat(499), folder: [..."abcdefghij"] });
    expect(await archived(admin)).toHaveLength(1);
    expect(await totals(t)).toEqual({ bookmarks: 4, history: 4 });
  });

  it("refuses a large batch, an old import and an entry that is not an import", async () => {
    const { t, admin } = await setup();
    const importBatch = api.bookmarks.imports.importBatch;
    const items = Array.from({ length: BOOKMARK_LIMITS.importBatch + 1 }, (_, index) => ({
      url: `https://example.com/${index}`,
      title: "",
      folder: [],
    }));
    await expect(admin.mutation(importBatch, { items })).rejects.toThrow(BookmarkError.ImportTooLarge);

    const { importId } = await admin.mutation(importBatch, { items: [] });
    vi.setSystemTime(NOW + BOOKMARK_LIMITS.importWindowMs);
    await expect(admin.mutation(importBatch, { importId, items: [] })).rejects.toThrow(BookmarkError.ImportNotFound);

    await add(admin);
    const entry = await t.run((ctx) => ctx.db.query("bookmarkHistory").order("desc").first());
    await expect(admin.mutation(importBatch, { importId: entry!._id, items: [] })).rejects.toThrow(
      BookmarkError.ImportNotFound,
    );
  });
});

describe("list, search and folders", () => {
  async function library() {
    const context = await setup();
    const { admin } = context;
    await add(admin, "https://example.com/root", { title: "Root" });
    await add(admin, "https://example.com/work", { title: "Work page", folder: ["Work"], tags: ["rag"] });
    await add(admin, "https://example.com/ai", { title: "Deep page", folder: ["Work", "AI"], tags: ["rag"] });
    await add(admin, "https://example.com/workshop", { title: "Shop page", folder: ["Workshop"] });
    return context;
  }

  const titles = (rows: { title: string }[]) => rows.map((row) => row.title).sort();

  it("filters by folder, subfolders and Tag", async () => {
    const { t, admin } = await library();
    const cases: [{ folder?: string[]; includeSubfolders?: boolean; tag?: string }, string[]][] = [
      [{}, ["Deep page", "Root", "Shop page", "Work page"]],
      [{ folder: [] }, ["Root"]],
      [{ folder: [], includeSubfolders: true }, ["Deep page", "Root", "Shop page", "Work page"]],
      [{ folder: ["Work"] }, ["Work page"]],
      [{ folder: ["Work"], includeSubfolders: true }, ["Deep page", "Work page"]],
      [{ tag: "RAG" }, ["Deep page", "Work page"]],
      [{ tag: "rag", folder: ["Work"] }, ["Work page"]],
      [{ tag: "unknown" }, []],
    ];
    for (const [filter, expected] of cases) {
      expect(titles((await admin.query(api.bookmarks.queries.list, { ...PAGE, ...filter })).page)).toEqual(expected);
      const found = await t.query(internal.bookmarks.queries.searchForUser, { userId: ADMIN, ...filter, limit: 20 });
      expect(titles(found.bookmarks)).toEqual(expected);
      expect(found.more).toBe(false);
    }
  });

  it("searches the title and the link, together with the filters", async () => {
    const { admin } = await library();
    const search = async (args: { text: string; folder?: string[]; includeSubfolders?: boolean; tag?: string }) =>
      titles((await admin.query(api.bookmarks.queries.search, { ...args, limit: 20 })).bookmarks);

    expect(await search({ text: "deep" })).toEqual(["Deep page"]);
    expect(await search({ text: "workshop" })).toEqual(["Shop page"]);
    expect(await search({ text: "page", folder: ["Work"] })).toEqual(["Work page"]);
    expect(await search({ text: "page", folder: ["Work"], includeSubfolders: true })).toEqual([
      "Deep page",
      "Work page",
    ]);
    expect(await search({ text: "page", tag: "rag" })).toEqual(["Deep page", "Work page"]);
    expect(await search({ text: "???" })).toEqual([]);
  });

  it("says when there are more results than the limit", async () => {
    const { admin } = await library();
    const result = await admin.query(api.bookmarks.queries.search, { limit: 2 });
    expect(result.bookmarks).toHaveLength(2);
    expect(result.more).toBe(true);
  });

  it("counts the Bookmarks of each folder", async () => {
    const { t, admin } = await library();
    await add(admin, "https://example.com/work2", { folder: ["Work"] });
    const expected = [
      { folder: [], count: 1 },
      { folder: ["Work"], count: 2 },
      { folder: ["Work", "AI"], count: 1 },
      { folder: ["Workshop"], count: 1 },
    ];
    expect(await admin.query(api.bookmarks.queries.folders, {})).toMatchObject({ folders: expected, isDone: true });
    expect(await t.query(internal.bookmarks.queries.foldersForUser, { userId: ADMIN })).toMatchObject({
      folders: expected,
    });
  });
});

describe("the daily job", () => {
  const run = async (t: Setup["t"]) => {
    await t.mutation(internal.bookmarks.cleanup.deleteExpired, { batch: 1 });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
  };

  it("deletes only archived Bookmarks of 30 days, with their Tags and with no history entry", async () => {
    const { t, admin } = await setup();
    const old = await add(admin, "https://example.com/old", { tags: ["rag"] });
    const recent = await add(admin, "https://example.com/recent", { tags: ["rag"] });
    const live = await add(admin, "https://example.com/live", { tags: ["rag"] });
    const { removeAt } = await admin.mutation(api.bookmarks.mutations.remove, { ids: [old] });
    vi.setSystemTime(NOW + 1000);
    await admin.mutation(api.bookmarks.mutations.remove, { ids: [recent] });
    const entries = (await history(admin)).length;

    vi.setSystemTime(removeAt - 1);
    await run(t);
    expect(await archived(admin)).toHaveLength(2);

    vi.setSystemTime(removeAt);
    await run(t);
    expect((await archived(admin)).map((bookmark) => bookmark.id)).toEqual([recent]);
    expect((await listed(admin)).map((bookmark) => bookmark.id)).toEqual([live]);
    expect(await history(admin)).toHaveLength(entries);
    const links = await t.run((ctx) => ctx.db.query("bookmarkTags").collect());
    expect(links.map((link) => link.bookmarkId).sort()).toEqual([recent, live].sort());
    expect((await totals(t))?.bookmarks).toBe(2);
  });

  it("deletes only history entries of 365 days", async () => {
    const { t, admin } = await setup();
    await add(admin, "https://example.com/1", { title: "Old" });
    vi.setSystemTime(NOW + 2000);
    await add(admin, "https://example.com/2", { title: "Recent" });

    vi.setSystemTime(NOW + 1000 + 365 * DAY_MS);
    await run(t);
    expect((await history(admin)).map((entry) => entry.title)).toEqual(["Recent"]);
    expect(await listed(admin)).toHaveLength(2);
    expect((await totals(t))?.history).toBe(1);
  });

  it("continues in a new batch when a batch is full", async () => {
    const { t, admin } = await setup();
    const count = BOOKMARK_LIMITS.cleanupBatchSize + 1;
    await t.run(async (ctx) => {
      for (let index = 0; index < count; index += 1) {
        const url = `https://example.com/${index}`;
        const row = { userId: ADMIN, url, urlKey: url, title: url, folder: [], searchText: url };
        await ctx.db.insert("bookmarks", { ...row, archivedAt: NOW - 31 * DAY_MS });
      }
    });
    await setTotals(t, { bookmarks: count });
    await run(t);
    expect(await archived(admin)).toEqual([]);
    expect((await totals(t))?.bookmarks).toBe(0);
  });
});

describe("Tag merge", () => {
  it("moves the Tags of live and archived Bookmarks", async () => {
    const { t, admin } = await setup();
    const both = await add(admin, "https://example.com/1", { tags: ["llm", "search", "ai"] });
    const gone = await add(admin, "https://example.com/2", { tags: ["llm"] });
    await admin.mutation(api.bookmarks.mutations.remove, { ids: [gone] });
    const tags = await admin.query(api.tags.list, {});
    const idOf = (name: string): Id<"tags"> => tags.find((tag) => tag.name === name)!._id;

    await admin.mutation(api.tags.merge, { from: idOf("llm"), into: idOf("ai") });

    expect(await listed(admin)).toMatchObject([{ id: both, tags: ["ai", "search"] }]);
    expect(await archived(admin)).toMatchObject([{ id: gone, tags: ["ai"] }]);
    const links: Doc<"bookmarkTags">[] = await t.run((ctx) => ctx.db.query("bookmarkTags").collect());
    expect(links).toHaveLength(3);
  });
});
