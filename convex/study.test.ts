// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import type { FunctionArgs } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { ErrorMessage, Role } from "./lib";
import { DocumentKind, DocumentStatus } from "./library/document";
import schema from "./schema";
import { STUDY_LIMITS, StudyError } from "./study/rules";

const modules = import.meta.glob("./**/*.ts");
const OWNER = "owner-user";
const OTHER = "other-user";
const MINUTE = 60_000;
const by = { kind: "accessToken" as const, id: "token", name: "Claude" };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 11, 26, 12));
});
afterEach(() => vi.useRealTimers());

async function setup() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    for (const userId of [OWNER, OTHER]) await ctx.db.insert("userRoles", { userId, role: Role.Admin });
  });
  return { t, owner: t.withIdentity({ subject: OWNER }), other: t.withIdentity({ subject: OTHER }) };
}
type T = Awaited<ReturnType<typeof setup>>["t"];

type BookOptions = { userId?: string; kind?: "epub" | "written"; status?: "ready" | "pending" };

async function insertBook(t: T, { userId = OWNER, kind = DocumentKind.Epub, status = "ready" }: BookOptions = {}) {
  return await t.run(async (ctx) => {
    const url = `book-${userId}`;
    const documentId = await ctx.db.insert("documents", {
      userId,
      url,
      cleanUrl: url,
      title: "Test Book",
      kind,
      status,
    });
    const chapter = await ctx.db.insert("sections", { userId, documentId, heading: "Ch. 1 Agents", order: 0 });
    const inside = (heading: string, order: number) =>
      ctx.db.insert("sections", { userId, documentId, heading, order, level: 2, parentId: chapter });
    const planning = await inside("Planning", 1);
    const memory = await inside("Memory", 2);
    const tools = await inside("Tools", 3);
    const fileId = await ctx.storage.store(new Blob(["picture"], { type: "image/webp" }));
    const figure = await ctx.db.insert("figures", {
      userId,
      documentId,
      sectionId: planning,
      path: "a.png",
      fileId,
      size: 7,
      width: 100,
      height: 50,
      caption: "The loop",
      order: 1,
    });
    return { documentId, chapter, planning, memory, tools, figure };
  });
}
type Book = Awaited<ReturnType<typeof insertBook>>;

async function start(t: T, book: Book, sectionIds: string[] = [book.planning, book.memory], userId = OWNER) {
  vi.advanceTimersByTime(MINUTE);
  const { documentId } = book;
  return await t.mutation(internal.study.sessions.startForUser, { userId, documentId, sectionIds, by });
}

type AttemptArgs = FunctionArgs<typeof internal.study.sessions.recordAttemptForUser>;

function attemptArgs(sessionId: string, sectionId: string, change: Partial<AttemptArgs> = {}): AttemptArgs {
  const base = { userId: OWNER, sessionId, sectionId, kind: "pretest" as const, prompt: "What is a plan?" };
  return { ...base, answer: "A list of steps", score: 1, gaps: ["No goal"], ...change };
}

async function attempt(t: T, sessionId: string, sectionId: string, change: Partial<AttemptArgs> = {}) {
  return await t.mutation(internal.study.sessions.recordAttemptForUser, attemptArgs(sessionId, sectionId, change));
}

type FinishArgs = FunctionArgs<typeof internal.study.sessions.finishForUser>;

async function finish(t: T, sessionId: string, change: Partial<FinishArgs> = {}) {
  const args = { userId: OWNER, sessionId, summary: "Studied plans", records: [], ...change };
  return await t.mutation(internal.study.sessions.finishForUser, args);
}

async function history(t: T, documentId?: string, userId = OWNER) {
  const book = documentId === undefined ? {} : { documentId };
  return await t.query(internal.study.history.historyForUser, { userId, limit: 5, ...book });
}

async function countRows(t: T) {
  return await t.run(async (ctx) => ({
    sessions: (await ctx.db.query("studySessions").collect()).length,
    attempts: (await ctx.db.query("studyAttempts").collect()).length,
    records: (await ctx.db.query("learningRecords").collect()).length,
    cards: (await ctx.db.query("cards").collect()).length,
    reviews: (await ctx.db.query("reviews").collect()).length,
  }));
}

async function oneRecord(t: T, book: Book, record: Partial<FinishArgs["records"][number]> = {}) {
  const { id } = await start(t, book);
  const records = [{ kind: "understood" as const, text: "Knows plans", ...record }];
  const [saved] = (await finish(t, id, { records })).records;
  if (!saved) throw new Error("no record");
  return saved;
}

describe("start a session", () => {
  it("keeps the location of each Section and stops the open session", async () => {
    const { t, owner } = await setup();
    const book = await insertBook(t);
    const first = await start(t, book);
    expect(first.stoppedSessionId).toBeNull();
    const second = await start(t, book, [book.tools]);
    expect(second.stoppedSessionId).toBe(first.id);
    const { sessions } = await history(t, book.documentId);
    expect(sessions.map(({ id, state }) => [id, state])).toEqual([
      [second.id, "open"],
      [first.id, "stopped"],
    ]);
    expect(sessions[1]?.sections.map((section) => section.location)).toEqual([
      "Ch. 1 Agents > Planning",
      "Ch. 1 Agents > Memory",
    ]);
    expect((await owner.query(api.study.history.current, {}))?.id).toBe(second.id);
  });

  it("refuses no Section, four Sections, the same Section twice and a Section of a different book", async () => {
    const { t } = await setup();
    const book = await insertBook(t);
    const second = await insertBook(t);
    const four = [book.chapter, book.planning, book.memory, book.tools];
    for (const ids of [[], four, [book.planning, book.planning]]) {
      await expect(start(t, book, ids)).rejects.toThrow(StudyError.SectionCount);
    }
    await expect(start(t, book, [second.planning])).rejects.toThrow(ErrorMessage.SectionNotFound);
    expect((await countRows(t)).sessions).toBe(0);
  });

  it("refuses a Document that is not a book, and a book that is not ready", async () => {
    const { t } = await setup();
    const note = await insertBook(t, { kind: DocumentKind.Written });
    await expect(start(t, note)).rejects.toThrow(StudyError.NotABook);
    const pending = await insertBook(t, { status: DocumentStatus.Pending });
    await expect(start(t, pending)).rejects.toThrow(StudyError.BookNotReady);
  });

  it("refuses a goal over the limit and a session over the limit of the book", async () => {
    const { t } = await setup();
    const book = await insertBook(t);
    const { documentId, planning } = book;
    const args = { userId: OWNER, documentId, sectionIds: [planning], by };
    const goal = "g".repeat(STUDY_LIMITS.textLength + 1);
    await expect(t.mutation(internal.study.sessions.startForUser, { ...args, goal })).rejects.toThrow("The goal");
    await t.run(async (ctx) => {
      for (let i = 0; i < STUDY_LIMITS.sessionsPerDocument; i++) {
        const row = { userId: OWNER, documentId, documentTitle: "", sections: [], startedAt: i, startedBy: by };
        await ctx.db.insert("studySessions", { ...row, finishedAt: i, attemptCount: 0 });
      }
    });
    await expect(start(t, book)).rejects.toThrow(StudyError.TooManyBookSessions);
  });
});

describe("record an Attempt", () => {
  it("averages the pretest and the posttest, and keeps the last explain-back", async () => {
    const { t } = await setup();
    const book = await insertBook(t);
    const { id } = await start(t, book);
    for (const score of [0, 1, 1]) await attempt(t, id, book.planning, { score });
    for (const score of [1, 3]) await attempt(t, id, book.planning, { kind: "explainBack", score });
    for (const score of [4, 3]) await attempt(t, id, book.planning, { kind: "posttest", score });
    await attempt(t, id, book.planning, { kind: "quiz", score: 0 });
    const { sections } = await finish(t, id);
    expect(sections).toMatchObject([
      { sectionId: book.planning, pretest: 0.7, explainBack: 3, posttest: 3.5 },
      { sectionId: book.memory, pretest: null, explainBack: null, posttest: null },
    ]);
  });

  it("refuses each value over its limit and saves nothing", async () => {
    const { t } = await setup();
    const book = await insertBook(t);
    const { id } = await start(t, book);
    const long = "x".repeat(STUDY_LIMITS.attemptTextLength + 1);
    const refused: [Partial<AttemptArgs>, string][] = [
      [{ prompt: long }, "The prompt has at most"],
      [{ prompt: " " }, "The prompt is empty"],
      [{ answer: long }, "The answer has at most"],
      [{ score: 5 }, StudyError.InvalidScore],
      [{ score: -1 }, StudyError.InvalidScore],
      [{ score: 1.5 }, StudyError.InvalidScore],
      [{ gaps: Array<string>(STUDY_LIMITS.gaps + 1).fill("gap") }, StudyError.TooManyGaps],
      [{ gaps: ["g".repeat(STUDY_LIMITS.gapLength + 1)] }, "The gap has at most"],
    ];
    for (const [change, message] of refused) {
      await expect(attempt(t, id, book.planning, change)).rejects.toThrow(message);
    }
    expect((await countRows(t)).attempts).toBe(0);
    await attempt(t, id, book.planning, { answer: "" });
    expect((await countRows(t)).attempts).toBe(1);
  });

  it("refuses attempt 201, a Section outside the session and a closed session", async () => {
    const { t } = await setup();
    const book = await insertBook(t);
    const { id } = await start(t, book);
    await expect(attempt(t, id, book.tools)).rejects.toThrow(StudyError.SectionNotInSession);
    await t.run(async (ctx) => ctx.db.patch(id, { attemptCount: STUDY_LIMITS.attemptsPerSession - 1 }));
    expect((await attempt(t, id, book.planning)).attemptsLeft).toBe(0);
    await expect(attempt(t, id, book.planning)).rejects.toThrow(StudyError.TooManyAttempts);
    await finish(t, id);
    await expect(attempt(t, id, book.planning)).rejects.toThrow(StudyError.SessionClosed);
    expect((await countRows(t)).attempts).toBe(1);
  });
});

describe("finish a session", () => {
  it("saves learning records with their location, and no Card or Review", async () => {
    const { t } = await setup();
    const book = await insertBook(t);
    const record = await oneRecord(t, book, { sectionId: book.planning, evidence: "Explained the loop" });
    expect(record).toMatchObject({ location: "Ch. 1 Agents > Planning", evidence: "Explained the loop" });
    expect(await countRows(t)).toEqual({ sessions: 1, attempts: 0, records: 1, cards: 0, reviews: 0 });
  });

  it("refuses a value over its limit, saves nothing and keeps the session open", async () => {
    const { t, owner } = await setup();
    const book = await insertBook(t);
    const { id } = await start(t, book);
    const long = "x".repeat(STUDY_LIMITS.textLength + 1);
    const good = { kind: "understood" as const, text: "Knows plans" };
    const refused: [Partial<FinishArgs>, string][] = [
      [{ summary: long, records: [good] }, "The summary has at most"],
      [{ summary: "" }, "The summary is empty"],
      [{ nextStep: long }, "The next step has at most"],
      [{ records: Array.from({ length: STUDY_LIMITS.recordsPerFinish + 1 }, () => good) }, StudyError.TooManyRecords],
      [{ records: [good, { ...good, text: long }] }, "The text of a learning record has at most"],
      [{ records: [good, { ...good, evidence: long }] }, "The evidence has at most"],
      [{ records: [good, { ...good, sectionId: book.tools }] }, StudyError.SectionNotInSession],
    ];
    for (const [change, message] of refused) await expect(finish(t, id, change)).rejects.toThrow(message);
    expect((await countRows(t)).records).toBe(0);
    expect((await owner.query(api.study.history.current, {}))?.id).toBe(id);
  });

  it("refuses more learning records than a book can have", async () => {
    const { t } = await setup();
    const book = await insertBook(t);
    const { id } = await start(t, book);
    const row = { userId: OWNER, documentId: book.documentId, sessionId: id, kind: "understood" as const, text: "x" };
    await t.run(async (ctx) => {
      for (let i = 0; i < STUDY_LIMITS.recordsPerDocument; i++) await ctx.db.insert("learningRecords", row);
    });
    const records = [{ kind: "understood" as const, text: "One more" }];
    await expect(finish(t, id, { records })).rejects.toThrow(StudyError.TooManyBookRecords);
    await finish(t, id);
  });
});

describe("the history", () => {
  it("gives the weak Sections first, then the next step and the last Attempts", async () => {
    const { t } = await setup();
    const book = await insertBook(t);
    const first = await start(t, book);
    await attempt(t, first.id, book.planning, { kind: "posttest", score: 4 });
    await attempt(t, first.id, book.memory, { kind: "posttest", score: 1 });
    await finish(t, first.id, { nextStep: "Study Tools" });
    const second = await start(t, book, [book.tools]);
    await attempt(t, second.id, book.tools, { score: 2 });
    const result = await history(t, book.documentId);
    expect(result.sections.map(({ sectionId, lastScore, weak }) => [sectionId, lastScore, weak])).toEqual([
      [book.memory, 1, true],
      [book.tools, 2, true],
      [book.planning, 4, false],
    ]);
    expect(result.nextStep).toBe("Study Tools");
    expect(result.lastSessionAttempts).toEqual([
      { sectionId: book.tools, kind: "pretest", prompt: "What is a plan?", score: 2, gaps: ["No goal"] },
    ]);
  });

  it("uses the newest score of a Section", async () => {
    const { t } = await setup();
    const book = await insertBook(t);
    const first = await start(t, book);
    await attempt(t, first.id, book.planning, { kind: "posttest", score: 1 });
    const second = await start(t, book, [book.planning]);
    await attempt(t, second.id, book.planning, { kind: "explainBack", score: 4 });
    const [section] = (await history(t, book.documentId)).sections.filter((row) => row.sectionId === book.planning);
    expect(section).toMatchObject({ posttest: 1, explainBack: 4, lastScore: 4, weak: false });
  });

  it("limits the count of sessions, and is empty for a new book", async () => {
    const { t } = await setup();
    const book = await insertBook(t);
    expect(await history(t, book.documentId)).toMatchObject({
      sessions: [],
      sections: [],
      records: [],
      nextStep: null,
    });
    for (let i = 0; i < STUDY_LIMITS.historySessions + 1; i++) await start(t, book);
    const args = { userId: OWNER, documentId: book.documentId, limit: 1000 };
    const { sessions } = await t.query(internal.study.history.historyForUser, args);
    expect(sessions).toHaveLength(STUDY_LIMITS.historySessions);
  });
});

describe("learning records", () => {
  it("replaces an old record, and brings it back when the new one is deleted", async () => {
    const { t, owner } = await setup();
    const book = await insertBook(t);
    const old = await oneRecord(t, book, { kind: "misconception", text: "Thinks that a plan is a tool" });
    const next = await oneRecord(t, book, { supersedes: old.id });
    const ids = async () => (await history(t, book.documentId)).records.map((record) => record.id);
    expect(await ids()).toEqual([next.id]);
    await expect(oneRecord(t, book, { supersedes: old.id })).rejects.toThrow(StudyError.RecordSuperseded);
    await owner.mutation(api.study.records.remove, { id: next.id });
    expect(await ids()).toEqual([old.id]);
  });

  it("changes only the given fields, and refuses a value over its limit", async () => {
    const { t, owner } = await setup();
    const book = await insertBook(t);
    const { id } = await oneRecord(t, book, { evidence: "Explained it" });
    await owner.mutation(api.study.records.update, { id, text: "Knows short plans" });
    const read = async () => (await owner.query(api.study.history.book, { documentId: book.documentId })).records[0];
    expect(await read()).toMatchObject({ text: "Knows short plans", evidence: "Explained it", kind: "understood" });
    const long = "x".repeat(STUDY_LIMITS.textLength + 1);
    await expect(owner.mutation(api.study.records.update, { id, text: long })).rejects.toThrow("at most");
    await expect(owner.mutation(api.study.records.update, { id, evidence: long })).rejects.toThrow("at most");
    await expect(owner.mutation(api.study.records.update, { id })).rejects.toThrow(StudyError.NothingToChange);
    await owner.mutation(api.study.records.update, { id, evidence: "" });
    expect(await read()).toMatchObject({ text: "Knows short plans", evidence: null });
  });
});

describe("the current Figure", () => {
  it("shows, hides and clears a Figure of the session", async () => {
    const { t, owner } = await setup();
    const book = await insertBook(t);
    const { id: sessionId } = await start(t, book);
    const show = (figureId?: string) =>
      t.mutation(internal.study.sessions.showFigureForUser, {
        userId: OWNER,
        sessionId,
        ...(figureId === undefined ? {} : { figureId }),
      });
    await show(book.figure);
    const shown = await owner.query(api.study.history.current, {});
    expect(shown).toMatchObject({ currentSectionId: book.planning, figure: { caption: "The loop", number: 1 } });
    await show();
    expect((await owner.query(api.study.history.current, {}))?.figure).toBeNull();
    await start(t, book, [book.memory]);
    await expect(show(book.figure)).rejects.toThrow(StudyError.SessionClosed);
  });

  it("refuses a Figure of a Section outside the session", async () => {
    const { t } = await setup();
    const book = await insertBook(t);
    const { id: sessionId } = await start(t, book, [book.memory]);
    const args = { userId: OWNER, sessionId, figureId: book.figure };
    await expect(t.mutation(internal.study.sessions.showFigureForUser, args)).rejects.toThrow(
      StudyError.FigureNotInSession,
    );
  });
});

describe("a second user", () => {
  it("cannot read or change the study data of the owner", async () => {
    const { t, other } = await setup();
    const book = await insertBook(t);
    const record = await oneRecord(t, book);
    const { id: sessionId } = await start(t, book);
    const asOther = { userId: OTHER, sessionId };
    const { sessions, records } = internal.study;

    await expect(start(t, book, [book.planning], OTHER)).rejects.toThrow(ErrorMessage.DocumentNotFound);
    await expect(attempt(t, sessionId, book.planning, { userId: OTHER })).rejects.toThrow(StudyError.SessionNotFound);
    await expect(finish(t, sessionId, { userId: OTHER })).rejects.toThrow(StudyError.SessionNotFound);
    await expect(t.mutation(sessions.showFigureForUser, asOther)).rejects.toThrow(StudyError.SessionNotFound);
    await expect(history(t, book.documentId, OTHER)).rejects.toThrow(ErrorMessage.DocumentNotFound);
    expect(await history(t, undefined, OTHER)).toMatchObject({ sessions: [], sections: [], records: [] });

    const { id } = record;
    const notFound = StudyError.RecordNotFound;
    await expect(t.mutation(records.updateForUser, { userId: OTHER, id, text: "x" })).rejects.toThrow(notFound);
    await expect(t.mutation(records.removeForUser, { userId: OTHER, id })).rejects.toThrow(notFound);
    await expect(other.mutation(api.study.records.update, { id, text: "x" })).rejects.toThrow(notFound);
    await expect(other.mutation(api.study.records.remove, { id })).rejects.toThrow(notFound);

    expect(await other.query(api.study.history.books, {})).toEqual([]);
    expect(await other.query(api.study.history.current, {})).toBeNull();
    const { documentId } = book;
    expect(await other.query(api.study.history.book, { documentId })).toEqual({ sections: [], records: [] });
  });

  it("cannot replace a record or show a Figure of the owner in their own session", async () => {
    const { t } = await setup();
    const book = await insertBook(t);
    const foreign = await insertBook(t, { userId: OTHER });
    const record = await oneRecord(t, book);
    const { id: sessionId } = await start(t, foreign, [foreign.planning], OTHER);
    const records = [{ kind: "understood" as const, text: "x", supersedes: record.id }];
    await expect(finish(t, sessionId, { userId: OTHER, records })).rejects.toThrow(StudyError.RecordNotFound);
    const args = { userId: OTHER, sessionId, figureId: book.figure };
    await expect(t.mutation(internal.study.sessions.showFigureForUser, args)).rejects.toThrow(
      ErrorMessage.FigureNotFound,
    );
  });
});

describe("the books", () => {
  it("lists each studied book once, with its last session, next step and weak count", async () => {
    const { t, owner } = await setup();
    const book = await insertBook(t);
    const second = await insertBook(t);
    const first = await start(t, book);
    await attempt(t, first.id, book.planning, { kind: "posttest", score: 1 });
    await finish(t, first.id, { nextStep: "Read Planning again" });
    await start(t, second);
    const last = await start(t, book);
    const books = await owner.query(api.study.history.books, {});
    expect(books).toMatchObject([
      { documentId: book.documentId, nextStep: "Read Planning again", weakCount: 1, lastSession: { id: last.id } },
      { documentId: second.documentId, nextStep: null, weakCount: 0 },
    ]);
  });
});
