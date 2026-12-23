import { describe, expect, it } from "vitest";
import { clientErrorReport, errorReference, safePath } from "./errorReference";
import { allowReport } from "./reportClientError";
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

describe("allowReport", () => {
  it("stops after 20 reports in one minute and starts again later", () => {
    const results = Array.from({ length: 22 }, () => allowReport(1_000_000));
    expect(results.filter(Boolean)).toHaveLength(20);
    expect(allowReport(1_000_000 + 60_000)).toBe(true);
  });
});
