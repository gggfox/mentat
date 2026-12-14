import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { isoNow } from "../convex/lib/time.ts";
import {
  compareRuns,
  DEFAULT_REBUILD_MAX_DOCUMENTS,
  DEFAULT_REBUILD_PAGE,
  formatReport,
  MAX_REBUILD_DOCUMENTS_PER_CALL,
  parseJsonOutput,
  questionsSchema,
  rebuildResultSchema,
  runFileName,
  runResultSchema,
  type SavedRun,
  savedRunSchema,
} from "./retrieval-eval-lib.ts";

export const QUESTIONS_PATH = "evals/retrieval-questions.json";
export const RUNS_DIR = "evals/runs";
export const USER_ID_ENV = "MENTAT_EVAL_USER_ID";

export type ConvexRunner = (functionName: string, args: unknown) => string;

export function convexCli(extraArgs: readonly string[]): ConvexRunner {
  return (functionName, args) =>
    execFileSync("pnpm", ["exec", "convex", "run", functionName, JSON.stringify(args), ...extraArgs], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
}

export type RunOptions = { userId: string; questionsPath: string; label: string | null; runsDir: string };

export function runEval(options: RunOptions, convex: ConvexRunner): { saved: SavedRun; path: string } {
  const questions = questionsSchema.parse(JSON.parse(readFileSync(options.questionsPath, "utf8")));
  const result = runResultSchema.parse(
    parseJsonOutput(convex("retrievalEval:run", { userId: options.userId, questions })),
  );
  const saved: SavedRun = { createdAt: isoNow(), label: options.label, ...result };
  mkdirSync(options.runsDir, { recursive: true });
  const path = join(options.runsDir, runFileName(saved.createdAt, saved.label));
  writeFileSync(path, `${JSON.stringify(saved, null, 2)}\n`);
  return { saved, path };
}

export type RebuildOptions = { userId: string; pageSize: number; maxDocuments: number; cursor: string | null };

export function rebuildAll(options: RebuildOptions, convex: ConvexRunner) {
  const totals = { rebuilt: 0, skipped: 0, failed: 0, pages: 0 };
  let cursor = options.cursor;
  let seen = 0;
  while (seen < options.maxDocuments) {
    const limit = Math.min(options.pageSize, options.maxDocuments - seen);
    const page = rebuildResultSchema.parse(
      parseJsonOutput(convex("libraryRebuild:rebuild", { userId: options.userId, limit, cursor })),
    );
    totals.rebuilt += page.rebuilt;
    totals.skipped += page.skipped;
    totals.failed += page.failed;
    totals.pages += 1;
    seen += limit;
    cursor = page.nextCursor;
    if (!cursor) return { ...totals, nextCursor: null };
  }
  return { ...totals, nextCursor: cursor };
}

function readSaved(path: string): SavedRun {
  return savedRunSchema.parse(JSON.parse(readFileSync(path, "utf8")));
}

function option(args: readonly string[], name: string): string | null {
  const index = args.indexOf(name);
  return index === -1 ? null : (args[index + 1] ?? null);
}

function convexArgs(args: readonly string[]): string[] {
  const separator = args.indexOf("--");
  return separator === -1 ? [] : args.slice(separator + 1);
}

function requireUserId(): string {
  const userId = process.env[USER_ID_ENV];
  if (!userId) throw new Error(`Set the environment variable ${USER_ID_ENV} to your user ID.`);
  return userId;
}

function positiveInteger(value: string | null, fallback: number, max: number): number {
  if (value === null) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > max) throw new Error(`Use a whole number from 1 to ${max}.`);
  return number;
}

const USAGE = [
  "Usage:",
  "  node scripts/retrieval-eval.ts run [--questions <file>] [--label <name>] [-- <convex run flags>]",
  "  node scripts/retrieval-eval.ts rebuild --yes [--page <1-50>] [--max <count>] [--cursor <value>] [-- <convex run flags>]",
  "  node scripts/retrieval-eval.ts compare <run-a.json> <run-b.json>",
].join("\n");

function main(args: string[]) {
  const [command, ...rest] = args;
  if (command === "run") {
    const { saved, path } = runEval(
      {
        userId: requireUserId(),
        questionsPath: option(rest, "--questions") ?? QUESTIONS_PATH,
        label: option(rest, "--label"),
        runsDir: RUNS_DIR,
      },
      convexCli(convexArgs(rest)),
    );
    console.log(formatReport(saved));
    console.log(`\nSaved: ${path}`);
    return;
  }
  if (command === "rebuild") {
    if (!rest.includes("--yes"))
      throw new Error("A rebuild makes one paid embedding call for each Document. Add --yes.");
    const totals = rebuildAll(
      {
        userId: requireUserId(),
        pageSize: positiveInteger(option(rest, "--page"), DEFAULT_REBUILD_PAGE, MAX_REBUILD_DOCUMENTS_PER_CALL),
        maxDocuments: positiveInteger(option(rest, "--max"), DEFAULT_REBUILD_MAX_DOCUMENTS, 100_000),
        cursor: option(rest, "--cursor"),
      },
      convexCli(convexArgs(rest)),
    );
    console.log(JSON.stringify(totals, null, 2));
    if (totals.nextCursor)
      console.log("The limit stopped the rebuild. Continue with --cursor and the value of nextCursor.");
    return;
  }
  if (command === "compare" && rest[0] && rest[1]) {
    console.log(compareRuns(readSaved(rest[0]), readSaved(rest[1])));
    return;
  }
  console.log(USAGE);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
