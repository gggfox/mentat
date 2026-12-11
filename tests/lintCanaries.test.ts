import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { CANARIES, GUARDED_RULES } from "../tooling/lint-canaries/manifest.ts";
import { type Diagnostic, idsAt, lintSources, ROOT } from "./support/biomeLint.ts";

const DIR = join(ROOT, "tooling", "lint-canaries");

type Setting = string | { level?: string };
type Rules = Record<string, Record<string, Setting> | string>;
type Config = { linter: { rules: Rules }; overrides: { linter?: { rules?: Rules }; plugins?: string[] }[] };

function configuredErrors(config: Config): string[] {
  const groups = [config.linter.rules, ...config.overrides.map((o) => o.linter?.rules ?? {})];
  const rules = groups.flatMap((group) =>
    Object.entries(group).flatMap(([name, entries]) =>
      typeof entries === "string"
        ? []
        : Object.entries(entries)
            .filter(([, setting]) => (typeof setting === "string" ? setting : setting.level) === "error")
            .map(([rule]) => `lint/${name}/${rule}`),
    ),
  );
  const plugins = config.overrides.flatMap((o) => (o.plugins ?? []).map((p) => `plugin:${basename(p)}`));
  return [...new Set([...rules, ...plugins])].sort();
}

const config: Config = JSON.parse(
  readFileSync(join(ROOT, "biome.jsonc"), "utf8")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/,(\s*[\]}])/g, "$1"),
);

const INSTANCES = Object.entries(CANARIES)
  .flatMap(([file, canary]) => canary.as.map((path) => ({ file, path, rules: canary.rules })))
  .map((c, i) => ({ ...c, path: c.path.replace(/canary(\.test)?\.(ts|tsx)$/, `canary${i}$1.$2`) }));

let diagnostics: Diagnostic[];

beforeAll(() => {
  diagnostics = lintSources(INSTANCES.map((c) => ({ path: c.path, code: readFileSync(join(DIR, c.file), "utf8") })));
}, 120_000);

describe("lint canaries", () => {
  test("the manifest and the canary folder list the same files", () => {
    const files = readdirSync(DIR).filter((f) => f.endsWith(".ts") && f !== "manifest.ts");
    expect(files.sort()).toEqual(Object.keys(CANARIES).sort());
  });

  test.each(INSTANCES)("$file as $path still fires $rules", (c) => {
    const fired = idsAt(diagnostics, c.path);
    for (const rule of c.rules) expect(fired, `${rule} stopped firing`).toContain(rule);
  });

  test("every guarded rule has a canary", () => {
    const covered = new Set(Object.values(CANARIES).flatMap((c) => c.rules));
    expect(GUARDED_RULES.filter((rule) => !covered.has(rule))).toEqual([]);
  });

  test("the guarded rules are the error rules and plugins of biome.jsonc", () => {
    expect([...GUARDED_RULES].sort()).toEqual(configuredErrors(config));
  });
});
