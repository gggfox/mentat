import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const FILES = sourceFiles("src").filter((file) => file !== "src/routeTree.gen.ts");
const PAGE = join("src", "components", "ui", "Page.tsx");

function offenders(pattern: RegExp, skip: readonly string[] = []): string[] {
  return FILES.filter((file) => !skip.includes(file) && pattern.test(readFileSync(file, "utf8")));
}

describe("shared UI parts", () => {
  it("uses useDialog, not the native alert, confirm or prompt", () => {
    expect(offenders(/(?<![\w.])(?:alert|prompt)\(/)).toEqual([]);
    expect(offenders(/(?<![\w.])confirm\(\s*[`"']/)).toEqual([]);
    expect(offenders(/window\.(?:alert|confirm|prompt)\(/)).toEqual([]);
  });

  it("builds each screen with Page, so every title sits in the same place", () => {
    expect(offenders(/className="screen"|page-width|ScreenHeader/, [PAGE])).toEqual([]);
  });

  it("uses the angular icon set, not an icon library", () => {
    expect(offenders(/from "lucide-react"/)).toEqual([]);
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    expect(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })).not.toContain("lucide-react");
  });
});
