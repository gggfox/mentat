import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const ROOT = join(import.meta.dirname, "..", "..");
const BIOME = join(ROOT, "node_modules", ".bin", "biome");
const GRIT_DIR = join(ROOT, "tooling", "biome");
const GRIT_MESSAGE = /message="((?:[^"\\]|\\.)*)"/;

export type Source = { path: string; code: string };
export type Diagnostic = { category: string; message: string; location: { path: string } };

const gritFiles = () => readdirSync(GRIT_DIR).filter((f) => f.endsWith(".grit"));

const pluginMessages = () =>
  gritFiles().map((f) => ({
    id: `plugin:${f}`,
    message: GRIT_MESSAGE.exec(readFileSync(join(GRIT_DIR, f), "utf8"))?.[1] ?? "",
  }));

export function lintSources(sources: readonly Source[]): Diagnostic[] {
  const dir = mkdtempSync(join(tmpdir(), "lint-config-"));
  try {
    copyFileSync(join(ROOT, "biome.jsonc"), join(dir, "biome.jsonc"));
    mkdirSync(join(dir, "tooling", "biome"), { recursive: true });
    for (const grit of gritFiles()) copyFileSync(join(GRIT_DIR, grit), join(dir, "tooling", "biome", grit));
    for (const s of sources) {
      const file = join(dir, s.path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, s.code);
    }
    const run = spawnSync(BIOME, ["lint", "--vcs-enabled=false", "--reporter=json", "--colors=off", "."], {
      cwd: dir,
      encoding: "utf8",
      maxBuffer: 1 << 28,
    });
    const parsed: { diagnostics: Diagnostic[] } = JSON.parse(run.stdout.slice(run.stdout.indexOf("{")));
    return parsed.diagnostics;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function idsAt(diagnostics: readonly Diagnostic[], path: string): string[] {
  const plugins = pluginMessages();
  return diagnostics
    .filter((d) => d.location.path === path)
    .map((d) =>
      d.category === "plugin" ? (plugins.find((p) => p.message === d.message)?.id ?? "plugin:unknown") : d.category,
    );
}
