import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import ts from "typescript";

export const BASELINE_PATH = "tests/commentRatchet.baseline.json";

const SCOPE = /^(src|convex|tests|scripts)\/.+\.(ts|tsx)$|^[^/]+\.ts$/;
const GENERATED = /_generated\/|routeTree\.gen\.ts$/;
const TOOL_DIRECTIVE =
  /biome-ignore|@ts-(expect-error|ignore|nocheck|check)|eslint-|@vitest|^\/\/\/\s*<|@jsx|istanbul|c8 ignore|v8 ignore|@license|@preserve|vite-ignore|@__PURE__|nosemgrep/;

export type Counts = Record<string, number>;

export function countComments(path: string, source: string): number {
  const kind = path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, kind);
  const seen = new Map<number, string>();
  const add = (ranges: ts.CommentRange[] | undefined) => {
    for (const range of ranges ?? []) seen.set(range.pos, source.slice(range.pos, range.end));
  };
  const visit = (node: ts.Node) => {
    add(ts.getLeadingCommentRanges(source, node.getFullStart()));
    add(ts.getTrailingCommentRanges(source, node.getEnd()));
    for (const child of node.getChildren(file)) visit(child);
  };
  visit(file);
  return [...seen.values()].filter((text) => !TOOL_DIRECTIVE.test(text)).length;
}

export function trackedFiles(): string[] {
  return execFileSync("git", ["ls-files", "-z"], { encoding: "utf8", maxBuffer: 1 << 26 })
    .split("\0")
    .filter((path) => SCOPE.test(path) && !GENERATED.test(path));
}

export function scan(files: string[] = trackedFiles()): Counts {
  const counts: Counts = {};
  for (const file of files) {
    const count = countComments(file, readFileSync(file, "utf8"));
    if (count > 0) counts[file] = count;
  }
  return counts;
}

export function readBaseline(): Counts {
  const baseline: Counts = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
  return baseline;
}

export function growth(current: Counts, baseline: Counts): { file: string; count: number; allowed: number }[] {
  return Object.entries(current)
    .filter(([file, count]) => count > (baseline[file] ?? 0))
    .map(([file, count]) => ({ file, count, allowed: baseline[file] ?? 0 }));
}

export function lowered(current: Counts, baseline: Counts): Counts {
  const next: Counts = {};
  for (const [file, allowed] of Object.entries(baseline)) {
    const count = Math.min(allowed, current[file] ?? 0);
    if (count > 0) next[file] = count;
  }
  return next;
}

function write(counts: Counts, verb: string) {
  writeFileSync(BASELINE_PATH, `${JSON.stringify(counts, null, 2)}\n`);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log(`${verb} ${BASELINE_PATH}: ${Object.keys(counts).length} files, ${total} comments.`);
}

function main(args: string[]) {
  const current = scan();
  if (args.includes("--init")) return write(current, "Wrote");
  if (args.includes("--update")) return write(lowered(current, readBaseline()), "Lowered");
  const over = growth(current, readBaseline());
  for (const { file, count, allowed } of over) console.log(`${file}: ${count} comments, ${allowed} allowed`);
  process.exitCode = over.length > 0 ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
