// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { ErrorMessage, Role } from "./lib";
import { DocumentKind, DocumentStatus } from "./library/document";
import { SourceError } from "./review/source";
import schema from "./schema";
import { STUDY_LIMITS, StudyError } from "./study/rules";

const modules = import.meta.glob("./**/*.ts");
const OWNER = "owner-user";
const OTHER = "other-user";
const SECTION_TEXT = "A plan is a list of steps with a goal.";

beforeEach(() => {
  vi.stubEnv("CONVEX_SITE_URL", "https://test.convex.site");
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

type T = ReturnType<typeof convexTest<typeof schema.tables>>;

async function insertBook(t: T, userId: string, kind: "epub" | "written" = DocumentKind.Epub) {
  return await t.run(async (ctx) => {
    const textFileId = await ctx.storage.store(new Blob([SECTION_TEXT]));
    const base = { userId, url: "book", cleanUrl: "book", title: "Test Book", kind, status: DocumentStatus.Ready };
    const documentId = await ctx.db.insert("documents", { ...base, textFileId });
    const chapter = await ctx.db.insert("sections", { userId, documentId, heading: "Ch. 6 Agents", order: 0 });
    const planning = await ctx.db.insert("sections", {
      userId,
      documentId,
      heading: "Planning",
      order: 1,
      parentId: chapter,
      textStart: 0,
      charCount: SECTION_TEXT.length,
    });
    const fileId = await ctx.storage.store(new Blob(["picture"], { type: "image/webp" }));
    const figure = { userId, documentId, sectionId: planning, path: "a.webp", fileId, size: 7, width: 10, height: 5 };
    const figureId = await ctx.db.insert("figures", { ...figure, caption: "The loop", order: 1 });
    return { documentId, chapter, planning, figureId };
  });
}

async function setup() {
  const t = convexTest(schema, modules);
  const tokenOf = async (userId: string) => {
    await t.run(async (ctx) => ctx.db.insert("userRoles", { userId, role: Role.Admin }));
    return (await t.withIdentity({ subject: userId }).action(api.accessTokens.create, { name: "Claude app" })).token;
  };
  return { t, owner: await tokenOf(OWNER), other: await tokenOf(OTHER), book: await insertBook(t, OWNER) };
}

type ToolResult = { isError?: boolean; content: { text: string }[] };

async function call(t: T, token: string, name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const response = await t.fetch("/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const { result }: { result: ToolResult } = await response.json();
  return result;
}

async function json<Result>(t: T, token: string, name: string, args: Record<string, unknown>): Promise<Result> {
  const result = await call(t, token, name, args);
  expect(result.isError, result.content[0]?.text).toBeFalsy();
  return JSON.parse(result.content[0]?.text ?? "");
}

async function refusal(t: T, token: string, name: string, args: Record<string, unknown>): Promise<string> {
  const result = await call(t, token, name, args);
  expect(result.isError, name).toBe(true);
  return result.content[0]?.text ?? "";
}

type Finished = { sections: { pretest: number; posttest: number }[]; records: { id: string; text: string }[] };
type History = { nextStep: string; records: { text: string }[]; sessions: { startedBy: string }[] };

const FACT = { type: "basic", front: "What is a plan?", back: "Steps with a goal", tags: ["agents"] };

async function startSession(t: T, token: string, book: Awaited<ReturnType<typeof insertBook>>): Promise<string> {
  const args = { documentId: book.documentId, sectionIds: [book.planning] };
  return (await json<{ id: string }>(t, token, "start_study_session", args)).id;
}

describe("the study tools", () => {
  it("run the full loop and return no Section text", async () => {
    const { t, owner, book } = await setup();
    const seen: unknown[] = [];
    const run = async <Result>(name: string, args: Record<string, unknown>) => {
      const result = await json<Result>(t, owner, name, args);
      seen.push(result);
      return result;
    };
    const { documentId, planning, figureId } = book;
    await run("get_study_history", { documentId });
    const { id: sessionId } = await run<{ id: string }>("start_study_session", { documentId, sectionIds: [planning] });
    const attempt = { sessionId, sectionId: planning, prompt: "What is a plan?" };
    await run("record_attempt", { ...attempt, kind: "pretest", answer: "", score: 0, gaps: ["Everything"] });
    expect((await json<{ text: string }>(t, owner, "get_section", { id: planning })).text).toBe(SECTION_TEXT);
    await run("record_attempt", { ...attempt, kind: "explainBack", answer: "Steps", score: 3 });
    await run("show_figure", { sessionId, figureId });
    await run("record_attempt", { ...attempt, kind: "posttest", answer: "Steps with an aim", score: 4 });
    const fact = await run<{ id: string }>("create_fact", { ...FACT, sectionId: planning });
    const finished = await run<Finished>("finish_study_session", {
      sessionId,
      summary: "Studied plans",
      nextStep: "Study memory",
      records: [{ kind: "understood", text: "Knows plans", sectionId: planning }],
    });
    expect(finished.sections).toMatchObject([{ pretest: 0, posttest: 4 }]);
    const id = finished.records[0]?.id;
    await run("update_learning_record", { id, text: "Knows short plans" });
    const history = await run<History>("get_study_history", {});
    expect(history).toMatchObject({
      nextStep: "Study memory",
      records: [{ text: "Knows short plans" }],
      sessions: [{ startedBy: "Claude app" }],
    });
    await run("delete_learning_record", { id });
    expect((await run<History>("get_study_history", { documentId })).records).toEqual([]);
    expect(await json(t, owner, "get_fact", { id: fact.id })).toMatchObject({
      documentId,
      source: { kind: "book", title: "Test Book", location: "Ch. 6 Agents > Planning" },
    });
    expect(JSON.stringify(seen)).not.toContain(SECTION_TEXT);
  });

  it("refuse a value over its limit", async () => {
    const { t, owner, book } = await setup();
    const { documentId, planning } = book;
    const four = Array.from({ length: STUDY_LIMITS.sectionsPerSession + 1 }, () => planning);
    await refusal(t, owner, "start_study_session", { documentId, sectionIds: four });
    const sessionId = await startSession(t, owner, book);
    const attempt = { sessionId, sectionId: planning, kind: "quiz", prompt: "Why?", answer: "x", score: 1 };
    const long = "x".repeat(STUDY_LIMITS.attemptTextLength + 1);
    for (const change of [{ prompt: long }, { answer: long }, { score: 5 }, { kind: "exam" }]) {
      await refusal(t, owner, "record_attempt", { ...attempt, ...change });
    }
    await refusal(t, owner, "get_study_history", { limit: STUDY_LIMITS.historySessions + 1 });
    const record = { kind: "understood", text: "x" };
    const records = Array.from({ length: STUDY_LIMITS.recordsPerFinish + 1 }, () => record);
    await refusal(t, owner, "finish_study_session", { sessionId, summary: "x", records });
    expect(await t.run(async (ctx) => ctx.db.query("studyAttempts").collect())).toEqual([]);
  });

  it("refuse the token of a second user", async () => {
    const { t, owner, other, book } = await setup();
    const { documentId, planning, figureId } = book;
    const sessionId = await startSession(t, owner, book);
    const attempt = { sessionId, sectionId: planning, kind: "quiz", prompt: "Why?", answer: "x", score: 1 };
    const cases: [string, Record<string, unknown>, string][] = [
      ["start_study_session", { documentId, sectionIds: [planning] }, ErrorMessage.DocumentNotFound],
      ["get_study_history", { documentId }, ErrorMessage.DocumentNotFound],
      ["record_attempt", attempt, StudyError.SessionNotFound],
      ["show_figure", { sessionId, figureId }, StudyError.SessionNotFound],
      ["finish_study_session", { sessionId, summary: "x" }, StudyError.SessionNotFound],
      ["create_fact", { ...FACT, sectionId: planning }, ErrorMessage.SectionNotFound],
    ];
    for (const [name, args, message] of cases) expect(await refusal(t, other, name, args)).toContain(message);
    const finished = await json<Finished>(t, owner, "finish_study_session", {
      sessionId,
      summary: "x",
      records: [{ kind: "understood", text: "Knows plans" }],
    });
    const id = finished.records[0]?.id;
    expect(await refusal(t, other, "update_learning_record", { id, text: "x" })).toContain(StudyError.RecordNotFound);
    expect(await refusal(t, other, "delete_learning_record", { id })).toContain(StudyError.RecordNotFound);
  });
});

describe("create_fact with a sectionId", () => {
  it("refuses a source too, a different Document, and a Section that is not in a book", async () => {
    const { t, owner, book } = await setup();
    const note = await insertBook(t, OWNER, DocumentKind.Written);
    const source = { kind: "other", title: "Notes" };
    const cases: [Record<string, unknown>, string][] = [
      [{ sectionId: book.planning, source }, SourceError.SourceAndSection],
      [{ sectionId: book.planning, documentId: note.documentId }, ErrorMessage.SectionNotFound],
      [{ sectionId: note.planning }, SourceError.SectionNotInBook],
      [{ sectionId: "unknown" }, ErrorMessage.SectionNotFound],
      [{}, "create_fact needs a source"],
    ];
    for (const [args, message] of cases) {
      expect(await refusal(t, owner, "create_fact", { ...FACT, ...args })).toContain(message);
    }
    expect(await t.run(async (ctx) => ctx.db.query("facts").collect())).toEqual([]);
  });
});
