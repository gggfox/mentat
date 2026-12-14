import { z } from "zod";

export const MAX_QUESTIONS = 50;
export const MAX_REBUILD_DOCUMENTS_PER_CALL = 50;
export const DEFAULT_REBUILD_PAGE = 20;
export const DEFAULT_REBUILD_MAX_DOCUMENTS = 100;

export const questionsSchema = z
  .array(z.object({ question: z.string().trim().min(1), expectedUrl: z.url() }))
  .min(1)
  .max(MAX_QUESTIONS);

export type Questions = z.infer<typeof questionsSchema>;

const settingsSchema = z.object({
  embeddingModel: z.string(),
  dimensions: z.number(),
  chunkerTargetTokens: z.number(),
  chunkerOverlapRatio: z.number(),
  topK: z.number(),
  readyDocumentCount: z.number(),
});

const caseSchema = z.object({
  question: z.string(),
  expectedUrl: z.string(),
  rank: z.number().nullable(),
  failed: z.boolean(),
});

const summarySchema = z.object({
  questionCount: z.number(),
  failedCount: z.number(),
  hitCount: z.number(),
  hitRate: z.number(),
  meanReciprocalRank: z.number(),
});

export const runResultSchema = z.object({
  settings: settingsSchema,
  summary: summarySchema,
  cases: z.array(caseSchema),
});

export const savedRunSchema = runResultSchema.extend({ createdAt: z.string(), label: z.string().nullable() });

export type RunResult = z.infer<typeof runResultSchema>;
export type SavedRun = z.infer<typeof savedRunSchema>;

export const rebuildResultSchema = z.object({
  rebuilt: z.number(),
  skipped: z.number(),
  failed: z.number(),
  nextCursor: z.string().nullable(),
});

export type RebuildResult = z.infer<typeof rebuildResultSchema>;

export function parseJsonOutput(stdout: string): unknown {
  const lines = stdout.split("\n");
  for (let start = 0; start < lines.length; start += 1) {
    if (!/^[{[]/.test(lines[start])) continue;
    try {
      return JSON.parse(lines.slice(start).join("\n"));
    } catch {}
  }
  throw new Error("The output of convex run has no JSON.");
}

export function runFileName(createdAt: string, label: string | null): string {
  const stamp = createdAt.replace(/[:.]/g, "-");
  const suffix = label ? `-${label.replace(/[^a-zA-Z0-9_-]/g, "_")}` : "";
  return `${stamp}${suffix}.json`;
}

export function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function formatReport(run: RunResult): string {
  const { settings, summary } = run;
  const lines = [
    `Questions: ${summary.questionCount} (failed: ${summary.failedCount})`,
    `Hit rate in the top ${settings.topK}: ${percent(summary.hitRate)} (${summary.hitCount} of ${summary.questionCount})`,
    `Mean reciprocal rank: ${summary.meanReciprocalRank.toFixed(3)}`,
    `Model: ${settings.embeddingModel}, ${settings.dimensions} dimensions`,
    `Chunker: ${settings.chunkerTargetTokens} tokens, overlap ${settings.chunkerOverlapRatio}`,
    `Ready Documents: ${settings.readyDocumentCount}`,
  ];
  const misses = run.cases.filter((item) => item.rank === null);
  if (misses.length > 0) {
    lines.push("", "Questions without a hit:");
    for (const item of misses) lines.push(`- ${item.failed ? "[failed] " : ""}${item.question} -> ${item.expectedUrl}`);
  }
  return lines.join("\n");
}

function settingChanges(before: RunResult["settings"], after: RunResult["settings"]): string[] {
  const previous = new Map(Object.entries(before));
  return Object.entries(after)
    .filter(([key, value]) => previous.get(key) !== value)
    .map(([key, value]) => `${key}: ${previous.get(key)} -> ${value}`);
}

function rankText(rank: number | null): string {
  return rank === null ? "miss" : String(rank);
}

export function compareRuns(before: RunResult, after: RunResult): string {
  const delta = (a: number, b: number) => `${b - a >= 0 ? "+" : ""}${(b - a).toFixed(3)}`;
  const lines = [
    `Hit rate: ${percent(before.summary.hitRate)} -> ${percent(after.summary.hitRate)} (${delta(before.summary.hitRate, after.summary.hitRate)})`,
    `Mean reciprocal rank: ${before.summary.meanReciprocalRank.toFixed(3)} -> ${after.summary.meanReciprocalRank.toFixed(3)} (${delta(before.summary.meanReciprocalRank, after.summary.meanReciprocalRank)})`,
  ];
  const changes = settingChanges(before.settings, after.settings);
  lines.push(changes.length > 0 ? `Settings changed: ${changes.join("; ")}` : "Settings: no change");
  const beforeRanks = new Map(before.cases.map((item) => [item.question, item.rank]));
  const moved = after.cases.filter(
    (item) => beforeRanks.has(item.question) && beforeRanks.get(item.question) !== item.rank,
  );
  if (moved.length > 0) {
    lines.push("", "Questions with a changed rank:");
    for (const item of moved)
      lines.push(`- ${item.question}: ${rankText(beforeRanks.get(item.question) ?? null)} -> ${rankText(item.rank)}`);
  }
  return lines.join("\n");
}
