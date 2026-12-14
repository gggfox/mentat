import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { rebuildAll, runEval } from "../scripts/retrieval-eval.ts";
import {
  compareRuns,
  formatReport,
  parseJsonOutput,
  questionsSchema,
  runFileName,
  type RunResult,
  savedRunSchema,
} from "../scripts/retrieval-eval-lib.ts";

const SETTINGS = {
  embeddingModel: "model-a",
  dimensions: 1536,
  chunkerTargetTokens: 400,
  chunkerOverlapRatio: 0.15,
  topK: 5,
  readyDocumentCount: 30,
};

function result(ranks: (number | null)[], settings = SETTINGS): RunResult {
  const cases = ranks.map((rank, index) => ({
    question: `question ${index}`,
    expectedUrl: `https://example.com/${index}`,
    rank,
    failed: false,
  }));
  const hits = ranks.filter((rank) => rank !== null);
  return {
    settings,
    summary: {
      questionCount: ranks.length,
      failedCount: 0,
      hitCount: hits.length,
      hitRate: hits.length / ranks.length,
      meanReciprocalRank: hits.reduce((total, rank) => total + 1 / rank, 0) / ranks.length,
    },
    cases,
  };
}

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "retrieval-eval-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("parseJsonOutput", () => {
  test("skips the log lines before the JSON", () => {
    expect(parseJsonOutput('Uploading functions...\n{\n  "a": 1\n}\n')).toEqual({ a: 1 });
  });

  test("throws when there is no JSON", () => {
    expect(() => parseJsonOutput("nothing here")).toThrow("no JSON");
  });
});

describe("questionsSchema", () => {
  test("accepts the example file", () => {
    const example = JSON.parse(readFileSync("evals/retrieval-questions.example.json", "utf8"));
    expect(questionsSchema.parse(example)).toHaveLength(2);
  });

  test("rejects an empty list, an empty question and a bad link", () => {
    expect(questionsSchema.safeParse([]).success).toBe(false);
    expect(questionsSchema.safeParse([{ question: " ", expectedUrl: "https://example.com" }]).success).toBe(false);
    expect(questionsSchema.safeParse([{ question: "q", expectedUrl: "not a link" }]).success).toBe(false);
  });

  test("rejects more than 50 questions", () => {
    const many = Array.from({ length: 51 }, () => ({ question: "q", expectedUrl: "https://example.com" }));
    expect(questionsSchema.safeParse(many).success).toBe(false);
  });
});

describe("runFileName", () => {
  test("has no colon and keeps the label safe", () => {
    expect(runFileName("2026-12-14T00:10:20.123Z", "big chunks/1")).toBe("2026-12-14T00-10-20-123Z-big_chunks_1.json");
    expect(runFileName("2026-12-14T00:10:20.123Z", null)).toBe("2026-12-14T00-10-20-123Z.json");
  });
});

describe("formatReport", () => {
  test("shows the hit rate, the reciprocal rank, the settings and the misses", () => {
    const text = formatReport(result([1, null, 2, 5]));
    expect(text).toContain("Hit rate in the top 5: 75.0% (3 of 4)");
    expect(text).toContain("Mean reciprocal rank: 0.425");
    expect(text).toContain("Model: model-a, 1536 dimensions");
    expect(text).toContain("- question 1 -> https://example.com/1");
  });
});

describe("compareRuns", () => {
  test("shows the score change, the setting change and the questions that moved", () => {
    const before = result([1, null, 3]);
    const after = result([1, 2, 1], { ...SETTINGS, chunkerTargetTokens: 200 });
    const text = compareRuns(before, after);
    expect(text).toContain("Hit rate: 66.7% -> 100.0% (+0.333)");
    expect(text).toContain("Settings changed: chunkerTargetTokens: 400 -> 200");
    expect(text).toContain("- question 1: miss -> 2");
    expect(text).toContain("- question 2: 3 -> 1");
    expect(text).not.toContain("question 0:");
  });

  test("reports no setting change", () => {
    expect(compareRuns(result([1]), result([1]))).toContain("Settings: no change");
  });
});

describe("runEval", () => {
  test("sends the questions, saves the run with its settings and the label", () => {
    const questionsPath = join(dir, "questions.json");
    writeFileSync(questionsPath, JSON.stringify([{ question: "What?", expectedUrl: "https://example.com/a" }]));
    const calls: { name: string; args: unknown }[] = [];
    const { saved, path } = runEval(
      { userId: "user-1", questionsPath, label: "base", runsDir: join(dir, "runs") },
      (name, args) => {
        calls.push({ name, args });
        return `Done.\n${JSON.stringify(result([2]))}`;
      },
    );
    expect(calls).toEqual([
      {
        name: "retrievalEval:run",
        args: { userId: "user-1", questions: [{ question: "What?", expectedUrl: "https://example.com/a" }] },
      },
    ]);
    expect(saved.label).toBe("base");
    expect(readdirSync(join(dir, "runs"))).toHaveLength(1);
    const onDisk = savedRunSchema.parse(JSON.parse(readFileSync(path, "utf8")));
    expect(onDisk.settings).toEqual(SETTINGS);
    expect(onDisk.summary.meanReciprocalRank).toBe(0.5);
  });

  test("does not save a run when the questions file is bad", () => {
    const questionsPath = join(dir, "questions.json");
    writeFileSync(questionsPath, "[]");
    expect(() =>
      runEval({ userId: "u", questionsPath, label: null, runsDir: join(dir, "runs") }, () => {
        throw new Error("must not call convex");
      }),
    ).toThrow();
  });
});

describe("rebuildAll", () => {
  const page = (rebuilt: number, nextCursor: string | null) =>
    JSON.stringify({ rebuilt, skipped: 0, failed: 0, nextCursor });

  test("walks the pages until the last one", () => {
    const limits: unknown[] = [];
    const pages = [page(2, "c1"), page(1, null)];
    const totals = rebuildAll({ userId: "u", pageSize: 2, maxDocuments: 100, cursor: null }, (_name, args) => {
      limits.push(args);
      return pages.shift() ?? "";
    });
    expect(totals).toEqual({ rebuilt: 3, skipped: 0, failed: 0, pages: 2, nextCursor: null });
    expect(limits).toEqual([
      { userId: "u", limit: 2, cursor: null },
      { userId: "u", limit: 2, cursor: "c1" },
    ]);
  });

  test("stops at the maximum and returns the cursor to continue", () => {
    const totals = rebuildAll({ userId: "u", pageSize: 2, maxDocuments: 3, cursor: null }, (_name, args) =>
      page(JSON.parse(JSON.stringify(args)).limit, "next"),
    );
    expect(totals).toMatchObject({ rebuilt: 3, pages: 2, nextCursor: "next" });
  });
});
