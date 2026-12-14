// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { Role } from "./lib";
import { CHUNKER_CONFIG } from "./library/chunker";
import { DocumentStatus } from "./library/document";
import { EMBEDDING_CONFIG } from "./library/embed";
import { RETRIEVAL_EVAL_MAX_QUESTIONS } from "./library/retrievalEval";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const ADMIN = "admin-user";
const MEMBER = "member-user";

function fakeVector(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_CONFIG.dimensions).fill(0);
  if (text.includes("cats")) vector[0] = 1;
  else if (text.includes("dogs")) vector[1] = 1;
  else vector[2] = 1;
  return vector;
}

let embeddingCalls = 0;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  embeddingCalls = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      embeddingCalls += 1;
      const body: { input: string[] } = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify({
          data: body.input.map((text, index) => ({ index, embedding: fakeVector(text) })),
          usage: { prompt_tokens: body.input.length },
        }),
      );
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    await ctx.db.insert("userRoles", { userId: ADMIN, role: Role.Admin });
  });
  return t;
}

type Test = Awaited<ReturnType<typeof setup>>;

async function indexedDocument(t: Test, slug: string, text: string): Promise<Id<"documents">> {
  const documentId = await t.run(async (ctx) => {
    const textFileId = await ctx.storage.store(new Blob([text]));
    return await ctx.db.insert("documents", {
      userId: ADMIN,
      url: `https://example.com/${slug}`,
      cleanUrl: `https://example.com/${slug}`,
      title: slug,
      kind: "webPage",
      status: DocumentStatus.Pending,
      textFileId,
    });
  });
  await t.action(internal.documentsIndex.index, { documentId });
  return documentId;
}

async function library(t: Test) {
  return {
    cats: await indexedDocument(t, "a", "# Pets\n\nAll about cats."),
    dogs: await indexedDocument(t, "b", "# Pets\n\nAll about dogs."),
    other: await indexedDocument(t, "c", "# Pets\n\nAll about birds."),
  };
}

describe("retrievalEval.run", () => {
  it("ranks the expected Document of each question and sums the scores", async () => {
    const t = await setup();
    await library(t);

    const result = await t.action(internal.retrievalEval.run, {
      userId: ADMIN,
      questions: [
        { question: "Tell me about cats", expectedUrl: "https://example.com/a" },
        { question: "Tell me about dogs", expectedUrl: "https://example.com/a" },
        { question: "Tell me about birds", expectedUrl: "https://example.com/c?utm_source=x" },
      ],
    });

    expect(result.cases.map((item) => item.rank)).toEqual([1, 2, 1]);
    expect(result.summary).toMatchObject({ questionCount: 3, failedCount: 0, hitCount: 3, hitRate: 1 });
    expect(result.summary.meanReciprocalRank).toBeCloseTo((1 + 0.5 + 1) / 3);
  });

  it("counts a miss when the expected Document is outside the top 5", async () => {
    const t = await setup();
    for (const slug of ["c1", "c2", "c3", "c4", "c5", "c6"])
      await indexedDocument(t, slug, "# Pets\n\nAll about cats.");
    await indexedDocument(t, "d", "# Pets\n\nAll about dogs.");

    const result = await t.action(internal.retrievalEval.run, {
      userId: ADMIN,
      questions: [{ question: "cats", expectedUrl: "https://example.com/d" }],
    });

    expect(result.cases[0]).toMatchObject({ rank: null, failed: false });
    expect(result.summary).toMatchObject({ hitCount: 0, hitRate: 0, meanReciprocalRank: 0 });
  });

  it("saves the settings of the run", async () => {
    const t = await setup();
    await library(t);

    const result = await t.action(internal.retrievalEval.run, {
      userId: ADMIN,
      questions: [{ question: "cats", expectedUrl: "https://example.com/a" }],
    });

    expect(result.settings).toEqual({
      embeddingModel: EMBEDDING_CONFIG.model,
      dimensions: EMBEDDING_CONFIG.dimensions,
      chunkerTargetTokens: CHUNKER_CONFIG.targetTokens,
      chunkerOverlapRatio: CHUNKER_CONFIG.overlapRatio,
      topK: 5,
      readyDocumentCount: 3,
    });
  });

  it("counts a question with an unknown expected Document as failed, with no model call", async () => {
    const t = await setup();
    await library(t);
    const before = embeddingCalls;

    const result = await t.action(internal.retrievalEval.run, {
      userId: ADMIN,
      questions: [{ question: "cats", expectedUrl: "https://example.com/missing" }],
    });

    expect(result.cases[0]).toMatchObject({ rank: null, failed: true });
    expect(result.summary).toMatchObject({ failedCount: 1, hitRate: 0 });
    expect(embeddingCalls).toBe(before);
  });

  it("refuses a member and a count of questions over the limit", async () => {
    const t = await setup();
    await expect(
      t.action(internal.retrievalEval.run, {
        userId: MEMBER,
        questions: [{ question: "cats", expectedUrl: "https://example.com/a" }],
      }),
    ).rejects.toThrow("not an admin");
    const tooMany = Array.from({ length: RETRIEVAL_EVAL_MAX_QUESTIONS + 1 }, () => ({
      question: "cats",
      expectedUrl: "https://example.com/a",
    }));
    await expect(t.action(internal.retrievalEval.run, { userId: ADMIN, questions: tooMany })).rejects.toThrow(
      "from 1 to",
    );
    await expect(t.action(internal.retrievalEval.run, { userId: ADMIN, questions: [] })).rejects.toThrow("from 1 to");
  });
});
