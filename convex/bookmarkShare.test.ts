// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { BOOKMARK_LIMITS, BookmarkError } from "./bookmarks/rules";
import { BOOKMARK_SHARE_LIMITS } from "./bookmarks/share";
import { Role } from "./lib";
import schema from "./schema";
import { MAX_SHARE_BODY_BYTES } from "./shareRequest";

const modules = import.meta.glob("./**/*.ts");
const ADMIN = "admin-user";
const LINK = "https://example.com/a";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function setup() {
  const t = convexTest(schema, modules);
  await t.run((ctx) => ctx.db.insert("userRoles", { userId: ADMIN, role: Role.Admin }));
  const admin = t.withIdentity({ subject: ADMIN });
  const { id, token } = await admin.action(api.accessTokens.create, { name: "iPhone Shortcut" });
  const post = (body: unknown, bearer: string | null = token) =>
    t.fetch("/bookmark", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  const rows = () => t.run((ctx) => ctx.db.query("bookmarks").collect());
  const history = () => t.run((ctx) => ctx.db.query("bookmarkHistory").collect());
  return { t, admin, id, post, rows, history };
}

describe("POST /bookmark", () => {
  it("adds a Bookmark with the Access token as the actor", async () => {
    const { id, post, rows, history } = await setup();
    const response = await post({
      url: LINK,
      title: " A\npage ",
      caller: { kind: "owner" },
      actor: { kind: "owner" },
      userId: "other-user",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      message: "Bookmark added: A page",
      status: "added",
      bookmarkId: expect.any(String),
    });
    expect(await rows()).toMatchObject([{ userId: ADMIN, url: LINK, title: "A page", folder: [] }]);
    expect(await history()).toMatchObject([
      { userId: ADMIN, action: "add", actor: { kind: "accessToken", id, name: "iPhone Shortcut" } },
    ]);
  });

  it("uses the link as the title when the body has no title", async () => {
    const { post, rows } = await setup();
    expect((await post({ url: LINK })).status).toBe(200);
    expect((await rows())[0]?.title).toBe(LINK);
  });

  it("cuts a title that is too long", async () => {
    const { post, rows } = await setup();
    expect((await post({ url: LINK, title: "t".repeat(BOOKMARK_LIMITS.titleLength + 1) })).status).toBe(200);
    expect((await rows())[0]?.title).toHaveLength(BOOKMARK_LIMITS.titleLength);
  });

  it("tells that a link is a Bookmark already, and changes nothing", async () => {
    const { post, rows, history } = await setup();
    await post({ url: LINK, title: "First" });
    const response = await post({ url: `${LINK}?utm_source=x`, title: "Second" });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "duplicate", message: "Already a Bookmark: First" });
    expect(await rows()).toHaveLength(1);
    expect(await history()).toHaveLength(1);
  });

  it("restores a link that is in the Archive", async () => {
    const { admin, post, rows, history } = await setup();
    const { bookmark } = await admin.mutation(api.bookmarks.mutations.add, { url: LINK, title: "Old" });
    await admin.mutation(api.bookmarks.mutations.remove, { ids: [bookmark.id] });
    const response = await post({ url: LINK, title: "New" });
    expect(await response.json()).toMatchObject({
      status: "restored",
      message: "Bookmark restored from the Archive: Old",
    });
    expect((await rows())[0]?.archivedAt).toBeUndefined();
    expect((await history()).at(-1)).toMatchObject({ action: "restore", actor: { kind: "accessToken" } });
  });

  it.each([null, "mentat_wrong"])("refuses the token %s", async (token) => {
    const { post, rows } = await setup();
    expect((await post({ url: LINK }, token)).status).toBe(401);
    expect(await rows()).toEqual([]);
  });

  it("refuses a revoked token", async () => {
    const { admin, id, post } = await setup();
    await admin.mutation(api.accessTokens.revoke, { id });
    expect((await post({ url: LINK })).status).toBe(401);
  });

  it("refuses the token of a user who is not an admin", async () => {
    const { t, post, rows } = await setup();
    await t.run(async (ctx) => {
      const role = await ctx.db.query("userRoles").first();
      if (role) await ctx.db.patch(role._id, { role: Role.Member });
    });
    expect((await post({ url: LINK })).status).toBe(403);
    expect(await rows()).toEqual([]);
  });

  it.each(["ftp://example.com/a", "javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "not a link", ""])(
    "refuses the link %j",
    async (url) => {
      const { post, rows, history } = await setup();
      const response = await post({ url });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: BookmarkError.InvalidLink });
      expect(await rows()).toEqual([]);
      expect(await history()).toEqual([]);
    },
  );

  it.each(["url=https://example.com", { title: "x" }, { url: 1 }, { url: LINK, title: 1 }, null])(
    "refuses the body %j",
    async (body) => {
      const { post } = await setup();
      expect((await post(body)).status).toBe(400);
    },
  );

  it("refuses a body over the size limit", async () => {
    const { post, rows } = await setup();
    expect((await post({ url: LINK, pad: "p".repeat(MAX_SHARE_BODY_BYTES) })).status).toBe(413);
    expect(await rows()).toEqual([]);
  });

  it("refuses a new Bookmark when the list is full", async () => {
    const { t, post, rows } = await setup();
    await t.run((ctx) =>
      ctx.db.insert("bookmarkTotals", { userId: ADMIN, bookmarks: BOOKMARK_LIMITS.perUser, history: 0 }),
    );
    expect((await post({ url: LINK })).status).toBe(409);
    expect(await rows()).toEqual([]);
  });

  it("does not log the link or the title", async () => {
    const lines: unknown[] = [];
    for (const level of ["log", "info", "warn", "error"] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void lines.push(...args));
    }
    const { post } = await setup();
    await post({ url: "https://example.com/private-page", title: "Private title" });
    await post({ url: "ftp://example.com/private-page", title: "Private title" });
    const text = JSON.stringify(lines);
    expect(text).toContain("/bookmark");
    expect(text).not.toMatch(/private/i);
  });
});

describe("the limit of POST /bookmark", () => {
  const { addsPerWindow, windowMs, scannedHistoryRows } = BOOKMARK_SHARE_LIMITS;

  it("stops the new Bookmarks of one token, then allows them after the window", async () => {
    const { admin, post, rows } = await setup();
    await admin.mutation(api.bookmarks.mutations.add, { url: "https://example.com/owner" });
    for (let i = 0; i < addsPerWindow; i += 1) {
      expect((await post({ url: `https://example.com/${i}` })).status).toBe(200);
    }
    const limited = await post({ url: "https://example.com/over" });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe(String(windowMs / 1000));
    expect(await rows()).toHaveLength(addsPerWindow + 1);

    vi.advanceTimersByTime(windowMs + 1000);
    expect((await post({ url: "https://example.com/over" })).status).toBe(200);
  });

  it("reads a limited count of history rows, and refuses when there are more", async () => {
    const { t, post } = await setup();
    await t.run(async (ctx) => {
      for (let i = 0; i < scannedHistoryRows; i += 1) {
        await ctx.db.insert("bookmarkHistory", {
          userId: ADMIN,
          at: Date.now(),
          action: "move",
          actor: { kind: "owner" },
          count: 1,
        });
      }
    });
    expect((await post({ url: LINK })).status).toBe(429);
  });
});
