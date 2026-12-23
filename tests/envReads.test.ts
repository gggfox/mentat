import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const ROOTS = ["convex", "src", "scripts", "tests"];
const SKIP = new Set(["node_modules", "_generated"]);
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;

const ALLOWED = new Set([
  "convex/env.ts",
  "src/lib/serverEnv.ts",
  "vite.config.ts",
  "playwright.config.ts",
  "scripts/pr-evidence-gate.ts",
  "tests/envReads.test.ts",
]);

const ENV_READ =
  /\bprocess\s*(\.\s*env\b|\[\s*["'`]env["'`]\s*\])|\bimport\.meta\.env\b|\{[^}]*\benv\b[^}]*\}\s*=\s*process\b/;

function codeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return codeFiles(path);
    return CODE.test(name) ? [path] : [];
  });
}

function filesThatReadEnv(): string[] {
  const top = readdirSync(root)
    .filter((name) => CODE.test(name))
    .map((name) => join(root, name));
  return [...top, ...ROOTS.flatMap((dir) => codeFiles(join(root, dir)))]
    .map((path) => relative(root, path))
    .filter((path) => ENV_READ.test(readFileSync(join(root, path), "utf8")));
}

describe("environment reads", () => {
  it("happen only in the typed env modules and the allow-list", () => {
    const outside = filesThatReadEnv().filter((path) => !ALLOWED.has(path));
    expect(outside, "Read the variable through convex/env.ts, src/lib/env.ts or src/lib/serverEnv.ts").toEqual([]);
  });

  it.each([
    ["process.env.X", true],
    ['process["env"]', true],
    ["import.meta.env.VITE_X", true],
    ["const { env } = process", true],
    ["convexEnv('X')", false],
    ["vi.stubEnv('X', 'y')", false],
  ])("finds %s: %s", (code, found) => {
    expect(ENV_READ.test(code)).toBe(found);
  });
});
