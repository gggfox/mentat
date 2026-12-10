// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import betterAuthTest from "@convex-dev/better-auth/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { components } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const SITE_URL = "http://localhost:3000";

function setup() {
  const t = convexTest(schema, modules);
  betterAuthTest.register(t);
  return t;
}

type Test = ReturnType<typeof setup>;

function post(t: Test, path: string, body: unknown, ip = "203.0.113.7") {
  return t.fetch(`/api/auth${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: SITE_URL,
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

async function statuses(
  t: Test,
  path: string,
  body: unknown,
  times: number,
  ipFor: (i: number) => string = () => "203.0.113.7",
) {
  const result: number[] = [];
  for (let i = 0; i < times; i++) {
    result.push((await post(t, path, body, ipFor(i))).status);
  }
  return result;
}

async function rateLimitRows(t: Test) {
  return await t.run(async (ctx) => {
    const page = await ctx.runQuery(components.betterAuth.adapter.findMany, {
      model: "rateLimit",
      paginationOpts: { cursor: null, numItems: 100 },
    });
    return page.page as Array<{ key: string; count: number }>;
  });
}

beforeEach(() => {
  vi.stubEnv("SITE_URL", SITE_URL);
  vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-test-secret-test-secret-32");
  vi.stubEnv("GOOGLE_CLIENT_ID", "test-client-id");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-client-secret");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the Better Auth rate limit", () => {
  it("refuses the sixth sign-in in one minute", async () => {
    const t = setup();
    const body = { email: "nobody@example.com", password: "wrong-password-1" };

    const result = await statuses(t, "/sign-in/email", body, 6);

    expect(result.slice(0, 5)).not.toContain(429);
    expect(result[5]).toBe(429);
  });

  it("refuses the fourth password reset request in one hour", async () => {
    const t = setup();
    const body = { email: "nobody@example.com", redirectTo: `${SITE_URL}/reset-password` };

    const result = await statuses(t, "/request-password-reset", body, 4);

    expect(result.slice(0, 3)).toEqual([200, 200, 200]);
    expect(result[3]).toBe(429);
  });

  it("refuses the sixth sign-in when each try sends a different X-Forwarded-For", async () => {
    const t = setup();
    const body = { email: "nobody@example.com", password: "wrong-password-1" };

    const result = await statuses(t, "/sign-in/email", body, 6, (i) => `198.51.100.${i + 1}`);

    expect(result[5]).toBe(429);
  });

  it("keeps the counts in the database, not in the isolate memory", async () => {
    const t = setup();
    const body = { email: "nobody@example.com", password: "wrong-password-1" };

    await statuses(t, "/sign-in/email", body, 2);

    const rows = await rateLimitRows(t);
    expect(rows.find((row) => row.key.endsWith("|/sign-in/email"))?.count).toBe(2);
  });
});
