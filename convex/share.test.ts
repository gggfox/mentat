// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { Role } from "./lib";
import schema from "./schema";
import { SHARE_CONFIG } from "./share";

const modules = import.meta.glob("./**/*.ts");
const ADMIN = "admin-user";
const MEMBER = "member-user";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    await ctx.db.insert("userRoles", { userId: ADMIN, role: Role.Admin });
    await ctx.db.insert("userRoles", { userId: MEMBER, role: Role.Member });
  });
  return t;
}

async function tokenFor(t: Awaited<ReturnType<typeof setup>>, userId: string): Promise<string> {
  const { token } = await t.withIdentity({ subject: userId }).action(api.accessTokens.create, { name: "Shortcut" });
  return token;
}

function post(t: Awaited<ReturnType<typeof setup>>, body: unknown, token?: string) {
  return t.fetch("/share", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /share", () => {
  it("saves a link and its note", async () => {
    const t = await setup();
    const token = await tokenFor(t, ADMIN);
    const response = await post(t, { url: "https://example.com/a?utm_source=x", note: "read later" }, token);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.duplicate).toBe(false);
    const docs = await t.run(async (ctx) => await ctx.db.query("documents").collect());
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ userId: ADMIN, cleanUrl: "https://example.com/a", note: "read later" });
  });

  it("returns the old Document for a link that is already saved", async () => {
    const t = await setup();
    const token = await tokenFor(t, ADMIN);
    await post(t, { url: "https://example.com/a" }, token);
    const response = await post(t, { url: "https://example.com/a" }, token);
    expect(response.status).toBe(200);
    expect((await response.json()).duplicate).toBe(true);
    expect(await t.run(async (ctx) => (await ctx.db.query("documents").collect()).length)).toBe(1);
  });

  it("refuses a request with no token", async () => {
    const t = await setup();
    const response = await post(t, { url: "https://example.com/a" });
    expect(response.status).toBe(401);
    expect(await t.run(async (ctx) => (await ctx.db.query("documents").collect()).length)).toBe(0);
  });

  it("refuses a bad token", async () => {
    const t = await setup();
    const response = await post(t, { url: "https://example.com/a" }, "mentat_wrong");
    expect(response.status).toBe(401);
  });

  it("refuses a token that the owner revoked", async () => {
    const t = await setup();
    const token = await tokenFor(t, ADMIN);
    const id = await t.run(async (ctx) => (await ctx.db.query("accessTokens").first())?._id);
    if (!id) throw new Error("no token");
    await t.withIdentity({ subject: ADMIN }).mutation(api.accessTokens.revoke, { id });
    expect((await post(t, { url: "https://example.com/a" }, token)).status).toBe(401);
  });

  it("refuses a token of a user who is not an admin", async () => {
    const t = await setup();
    const token = await tokenFor(t, ADMIN);
    await t.run(async (ctx) => {
      const role = await ctx.db
        .query("userRoles")
        .filter((q) => q.eq(q.field("userId"), ADMIN))
        .first();
      if (role) await ctx.db.patch(role._id, { role: Role.Member });
    });
    expect((await post(t, { url: "https://example.com/a" }, token)).status).toBe(403);
  });

  it.each([
    ["not a link", { url: "not a link" }],
    ["a ftp link", { url: "ftp://example.com/file" }],
  ])("refuses %s", async (_name, body) => {
    const t = await setup();
    const token = await tokenFor(t, ADMIN);
    expect((await post(t, body, token)).status).toBe(400);
  });

  it("refuses a body that is not JSON, or has no link", async () => {
    const t = await setup();
    const token = await tokenFor(t, ADMIN);
    expect((await post(t, "url=https://example.com", token)).status).toBe(400);
    expect((await post(t, { note: "x" }, token)).status).toBe(400);
  });

  it("refuses a link or note over the limit", async () => {
    const t = await setup();
    const token = await tokenFor(t, ADMIN);
    const longUrl = `https://example.com/${"a".repeat(SHARE_CONFIG.maxUrlLength)}`;
    expect((await post(t, { url: longUrl }, token)).status).toBe(400);
    const longNote = "n".repeat(SHARE_CONFIG.maxNoteLength + 1);
    expect((await post(t, { url: "https://example.com/a", note: longNote }, token)).status).toBe(400);
  });

  it("refuses a body over the size limit", async () => {
    const t = await setup();
    const token = await tokenFor(t, ADMIN);
    const body = JSON.stringify({ url: "https://example.com/a", pad: "p".repeat(SHARE_CONFIG.maxBodyBytes) });
    expect((await post(t, body, token)).status).toBe(413);
  });

  it("limits the saves in one window, then allows them after the window", async () => {
    const t = await setup();
    const token = await tokenFor(t, ADMIN);
    for (let i = 0; i < SHARE_CONFIG.maxSavesPerWindow; i++) {
      expect((await post(t, { url: `https://example.com/${i}` }, token)).status).toBe(200);
    }
    const limited = await post(t, { url: "https://example.com/over" }, token);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe(String(SHARE_CONFIG.windowMs / 1000));
    vi.advanceTimersByTime(SHARE_CONFIG.windowMs + 1000);
    expect((await post(t, { url: "https://example.com/over" }, token)).status).toBe(200);
  });

  it("accepts only POST", async () => {
    const t = await setup();
    const token = await tokenFor(t, ADMIN);
    const response = await t.fetch("/share", { method: "GET", headers: { Authorization: `Bearer ${token}` } });
    expect(response.status).toBeGreaterThanOrEqual(400);
  });
});
