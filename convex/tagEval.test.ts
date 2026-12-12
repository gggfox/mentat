// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { Role } from "./lib";
import { DocumentStatus } from "./library/document";
import { UsageKind } from "./library/usage";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const ADMIN = "admin-user";
const OTHER = "other-admin-user";
const MEMBER = "member-user";

let llmAnswer = '{"tags":["rag"]}';
let fetchCount = 0;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  llmAnswer = '{"tags":["rag"]}';
  fetchCount = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      fetchCount += 1;
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: llmAnswer } }],
          usage: { prompt_tokens: 90, completion_tokens: 10, total_tokens: 100, cost: 0.0002 },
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
    await ctx.db.insert("userRoles", { userId: OTHER, role: Role.Admin });
  });
  return t;
}

type Test = Awaited<ReturnType<typeof setup>>;

async function insertDocument(t: Test, userId: string, withText = true): Promise<Id<"documents">> {
  return await t.run(async (ctx) => {
    const textFileId = withText ? await ctx.storage.store(new Blob(["Retrieval with vectors."])) : undefined;
    return await ctx.db.insert("documents", {
      userId,
      url: `https://example.com/${Math.random()}`,
      cleanUrl: `https://example.com/${Math.random()}`,
      title: "RAG",
      kind: "webPage",
      status: DocumentStatus.Ready,
      ...(textFileId ? { textFileId } : {}),
    });
  });
}

async function addEdit(t: Test, userId: string, documentId: Id<"documents">, after: string[]) {
  await t.run((ctx) => ctx.db.insert("tagEdits", { userId, documentId, before: ["old"], after }));
}

describe("tagEval.listCases", () => {
  it("returns the newest edit of each Document and skips other users and Documents without text", async () => {
    const t = await setup();
    const first = await insertDocument(t, ADMIN);
    const second = await insertDocument(t, ADMIN);
    const noText = await insertDocument(t, ADMIN, false);
    const foreign = await insertDocument(t, OTHER);
    await addEdit(t, ADMIN, first, ["old edit"]);
    await addEdit(t, ADMIN, first, ["rag", "search"]);
    await addEdit(t, ADMIN, second, ["cooking"]);
    await addEdit(t, ADMIN, noText, ["x"]);
    await addEdit(t, OTHER, foreign, ["y"]);

    const cases = await t.query(internal.tagEval.listCases, { userId: ADMIN, limit: 10 });

    expect(cases.map((c) => [c.documentId, c.expected])).toEqual([
      [second, ["cooking"]],
      [first, ["rag", "search"]],
    ]);
  });

  it("respects the limit and refuses a user who is not an admin", async () => {
    const t = await setup();
    for (let i = 0; i < 3; i++) await addEdit(t, ADMIN, await insertDocument(t, ADMIN), ["rag"]);
    await addEdit(t, MEMBER, await insertDocument(t, MEMBER), ["rag"]);

    expect(await t.query(internal.tagEval.listCases, { userId: ADMIN, limit: 2 })).toHaveLength(2);
    expect(await t.query(internal.tagEval.listCases, { userId: MEMBER, limit: 2 })).toEqual([]);
  });
});

describe("tagEval.run", () => {
  it("scores the LLM Tags against the manual edits and records the usage", async () => {
    const t = await setup();
    await addEdit(t, ADMIN, await insertDocument(t, ADMIN), ["rag", "search"]);

    const summary = await t.action(internal.tagEval.run, { userId: ADMIN, limit: 5 });

    expect(summary).toEqual({ caseCount: 1, failedCount: 0, precision: 1, recall: 0.5, firstTagHitRate: 1 });
    const events = await t.run((ctx) => ctx.db.query("usageEvents").collect());
    expect(events.map((e) => e.kind)).toEqual([UsageKind.Tagging]);
  });

  it("counts a bad LLM answer as a failed case", async () => {
    const t = await setup();
    await addEdit(t, ADMIN, await insertDocument(t, ADMIN), ["rag"]);
    llmAnswer = "not json";

    const summary = await t.action(internal.tagEval.run, { userId: ADMIN, limit: 5 });

    expect(summary).toMatchObject({ caseCount: 1, failedCount: 1, precision: 0 });
  });

  it("counts a failed model call as a failed case and goes on", async () => {
    const t = await setup();
    await addEdit(t, ADMIN, await insertDocument(t, ADMIN), ["rag"]);
    await addEdit(t, ADMIN, await insertDocument(t, ADMIN), ["rag"]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );

    const summary = await t.action(internal.tagEval.run, { userId: ADMIN, limit: 5 });

    expect(summary).toMatchObject({ caseCount: 2, failedCount: 2, precision: 0 });
  });

  it("refuses a limit above the maximum before any model call", async () => {
    const t = await setup();
    await expect(t.action(internal.tagEval.run, { userId: ADMIN, limit: 51 })).rejects.toThrow("limit");
    await expect(t.action(internal.tagEval.run, { userId: ADMIN, limit: 0 })).rejects.toThrow("limit");
    expect(fetchCount).toBe(0);
  });
});
