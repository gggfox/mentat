import { describe, expect, it } from "vitest";
import { clientErrorReport, errorReference, safePath } from "./errorReference";
import { callerKey, createReportLimiter } from "./reportLimiter";
import { hasCachedAdminRole } from "./roleCache";

function storageOf(entries: Record<string, string>) {
  const keys = Object.keys(entries);
  return { length: keys.length, key: (i: number) => keys[i] ?? null, getItem: (k: string) => entries[k] ?? null };
}

describe("errorReference", () => {
  it("gives the same code for the same error and another code for another error", () => {
    expect(errorReference(new Error("a"))).toBe(errorReference(new Error("a")));
    expect(errorReference(new Error("a"))).not.toBe(errorReference(new Error("b")));
    expect(errorReference(new Error("a"))).toMatch(/^E-[0-9A-F]{6}$/);
  });

  it("gives a code for a value that is not an Error", () => {
    expect(errorReference("text")).toMatch(/^E-[0-9A-F]{6}$/);
  });
});

describe("clientErrorReport", () => {
  it("removes ids, links with queries and emails", () => {
    const error = new Error("no user ann@example.com at https://x.test/a?token=1");
    const report = clientErrorReport(error, "/trip/k57abcdefghijklmnop12345");
    expect(report.message).not.toContain("ann@example.com");
    expect(report.message).not.toContain("token=1");
    expect(report.path).toBe("/trip/:id");
  });

  it("keeps short path segments", () => {
    expect(safePath("/review")).toBe("/review");
  });
});

describe("hasCachedAdminRole", () => {
  it("is true only when a cached role is admin", () => {
    expect(hasCachedAdminRole(storageOf({ "mentat.role.u1": "admin" }))).toBe(true);
    expect(hasCachedAdminRole(storageOf({ "mentat.role.u1": "member" }))).toBe(false);
    expect(hasCachedAdminRole(storageOf({ other: "admin" }))).toBe(false);
  });
});

describe("report limiter", () => {
  it("limits one caller to 5 reports in a minute and keeps the others", () => {
    const allow = createReportLimiter();
    const results = Array.from({ length: 8 }, () => allow(1_000_000, "a"));
    expect(results.filter(Boolean)).toHaveLength(5);
    expect(allow(1_000_000, "b")).toBe(true);
    expect(allow(1_000_000 + 60_000, "a")).toBe(true);
  });

  it("does not count the reports that a caller sends over its limit in the total", () => {
    const allow = createReportLimiter();
    for (let i = 0; i < 100; i += 1) allow(1_000_000, "noisy");
    const others = Array.from({ length: 15 }, (_, i) => allow(1_000_000, `other-${i}`));
    expect(others.every(Boolean)).toBe(true);
  });

  it("limits all callers together to 20 reports in a minute", () => {
    const allow = createReportLimiter();
    const results = Array.from({ length: 30 }, (_, i) => allow(1_000_000, `caller-${i}`));
    expect(results.filter(Boolean)).toHaveLength(20);
  });
});

describe("callerKey", () => {
  it("uses the last address, which the proxy adds, not the first, which a caller can set", () => {
    expect(callerKey("6.6.6.6, 203.0.113.9")).toBe("203.0.113.9");
    expect(callerKey(undefined)).toBe("unknown");
  });
});
