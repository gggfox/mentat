import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { ROOT } from "./support/biomeLint.ts";

const BASELINE = join(ROOT, "tests", "lintFileLists.baseline.json");

type Config = { overrides: { includes?: string[] }[] };

function listedFiles(): string[] {
  const text = readFileSync(join(ROOT, "biome.jsonc"), "utf8")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/,(\s*[\]}])/g, "$1");
  const config: Config = JSON.parse(text);
  const paths = config.overrides.flatMap((o) => o.includes ?? []).map((p) => p.replace(/^!/, ""));
  return [...new Set(paths.filter((p) => /\.(ts|tsx)$/.test(p) && !p.includes("*")))].sort();
}

describe("lint file lists", () => {
  test("biome.jsonc lists no file that the baseline lacks", () => {
    const baseline: string[] = JSON.parse(readFileSync(BASELINE, "utf8"));
    expect(listedFiles().filter((file) => !baseline.includes(file))).toEqual([]);
  });

  test("the baseline lists only files that exist", () => {
    const baseline: string[] = JSON.parse(readFileSync(BASELINE, "utf8"));
    const missing = baseline.filter((file) => {
      try {
        readFileSync(join(ROOT, file));
        return false;
      } catch {
        return true;
      }
    });
    expect(missing).toEqual([]);
  });
});
