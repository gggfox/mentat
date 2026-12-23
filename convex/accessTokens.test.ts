// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import { ACCESS_TOKEN_CONFIG, generateAccessToken, hashAccessToken } from "./accessTokens";
import { ErrorMessage, Role } from "./lib";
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

describe("generateAccessToken", () => {
  it("makes a different token each time, with the marker", () => {
    const first = generateAccessToken();
    const second = generateAccessToken();
    expect(first).not.toBe(second);
    expect(first.startsWith(ACCESS_TOKEN_CONFIG.marker)).toBe(true);
    expect(first).toMatch(/^mentat_[A-Za-z0-9_-]{43}$/);
  });
});

describe("accessTokens.create", () => {
  it("returns the token one time and stores only its hash and prefix", async () => {
    const { t, admin } = await setup();

    const { id, token } = await admin.action(api.accessTokens.create, {
      name: "  Claude Code  ",
    });

    const stored = await t.run((ctx) => ctx.db.get(id));
    expect(stored).toMatchObject({
      userId: ADMIN,
      name: "Claude Code",
      tokenHash: await hashAccessToken(token),
      prefix: token.slice(0, ACCESS_TOKEN_CONFIG.prefixLength),
    });
    expect(Object.values(stored ?? {})).not.toContain(token);
  });

  it("refuses a member", async () => {
    const { member } = await setup();
    await expect(member.action(api.accessTokens.create, { name: "Laptop" })).rejects.toThrow(
      ErrorMessage.NotAuthorized,
    );
  });

  it("refuses an empty name", async () => {
    const { admin } = await setup();
    await expect(admin.action(api.accessTokens.create, { name: "   " })).rejects.toThrow(
      ErrorMessage.AccessTokenNameRequired,
    );
  });

  it("refuses more than the maximum count of tokens", async () => {
    const { admin } = await setup();
    for (let i = 0; i < ACCESS_TOKEN_CONFIG.maxPerUser; i++) {
      await admin.action(api.accessTokens.create, { name: `Token ${i}` });
    }
    await expect(admin.action(api.accessTokens.create, { name: "One more" })).rejects.toThrow(
      ErrorMessage.TooManyAccessTokens,
    );
  });
});

describe("accessTokens.list", () => {
  it("lists only the tokens of the current admin, without the hash", async () => {
    const { admin, otherAdmin } = await setup();
    const { token } = await admin.action(api.accessTokens.create, {
      name: "Mine",
    });
    await otherAdmin.action(api.accessTokens.create, { name: "Theirs" });

    const tokens = await admin.query(api.accessTokens.list, {});

    expect(tokens).toHaveLength(1);
    expect(tokens[0]).toEqual({
      _id: expect.any(String),
      _creationTime: expect.any(Number),
      name: "Mine",
      prefix: token.slice(0, ACCESS_TOKEN_CONFIG.prefixLength),
      lastUsedAt: undefined,
    });
  });
});

describe("accessTokens.revoke", () => {
  it("deletes the token, so it does not authenticate", async () => {
    const { t, admin } = await setup();
    const { id, token } = await admin.action(api.accessTokens.create, {
      name: "Laptop",
    });

    await admin.mutation(api.accessTokens.revoke, { id });

    const check = await t.mutation(internal.accessTokens.authenticateAndRecordUse, {
      tokenHash: await hashAccessToken(token),
    });
    expect(check).toEqual({ status: "unknown" });
  });

  it("refuses the token of another admin", async () => {
    const { admin, otherAdmin } = await setup();
    const { id } = await otherAdmin.action(api.accessTokens.create, {
      name: "Theirs",
    });
    await expect(admin.mutation(api.accessTokens.revoke, { id })).rejects.toThrow(ErrorMessage.AccessTokenNotFound);
  });
});

describe("accessTokens.authenticateAndRecordUse", () => {
  it("finds the user of the token and records the time of use", async () => {
    const { t, admin } = await setup();
    const { id, token } = await admin.action(api.accessTokens.create, {
      name: "Laptop",
    });

    const check = await t.mutation(internal.accessTokens.authenticateAndRecordUse, {
      tokenHash: await hashAccessToken(token),
    });

    expect(check).toEqual({
      status: "valid",
      userId: ADMIN,
      caller: { kind: "accessToken", id, name: "Laptop" },
    });
    const stored = await t.run((ctx) => ctx.db.get(id));
    expect(stored?.lastUsedAt).toEqual(expect.any(Number));
  });

  it("refuses the token of a user who is not an admin now", async () => {
    const { t, admin } = await setup();
    const { token } = await admin.action(api.accessTokens.create, {
      name: "Laptop",
    });
    await t.run(async (ctx) => {
      const role = await ctx.db
        .query("userRoles")
        .withIndex("by_userId", (q) => q.eq("userId", ADMIN))
        .unique();
      if (role) await ctx.db.patch(role._id, { role: Role.Member });
    });

    const check = await t.mutation(internal.accessTokens.authenticateAndRecordUse, {
      tokenHash: await hashAccessToken(token),
    });
    expect(check).toEqual({ status: "notAdmin" });
  });
});
