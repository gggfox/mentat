import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const CONVEX_DIR = dirname(fileURLToPath(import.meta.url));
const ALLOWED_PACKAGES = new Set(["convex/server", "convex/values"]);
const IMPORT_PATTERN = /^\s*(?:import|export)\s[^;]*?from\s+["']([^"']+)["']/gm;

function resolveModule(from: string, specifier: string) {
  const base = resolve(dirname(from), specifier);
  return [`${base}.ts`, resolve(base, "index.ts")].find(existsSync);
}

function walkSchemaImports() {
  const files = new Set<string>();
  const packages = new Map<string, string>();
  const queue = [resolve(CONVEX_DIR, "schema.ts")];
  for (const file of queue) {
    if (files.has(file)) continue;
    files.add(file);
    const source = readFileSync(file, "utf8");
    for (const [, specifier] of source.matchAll(IMPORT_PATTERN)) {
      if (specifier.startsWith(".")) {
        const next = resolveModule(file, specifier);
        if (next && !next.includes("_generated")) queue.push(next);
      } else {
        packages.set(specifier, file);
      }
    }
  }
  return { files, packages };
}

describe("convex/schema.ts import graph", () => {
  it("does not import ts-fsrs", () => {
    const { packages } = walkSchemaImports();
    expect([...packages.keys()]).not.toContain("ts-fsrs");
  });

  it("imports only convex packages", () => {
    const { packages } = walkSchemaImports();
    const unexpected = [...packages.keys()].filter((name) => !ALLOWED_PACKAGES.has(name));
    expect(unexpected).toEqual([]);
  });
});
