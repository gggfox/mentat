import { ConvexError, v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { internalMutation, type MutationCtx, type QueryCtx } from "../_generated/server";
import { ErrorMessage } from "../lib";
import { nowMs } from "../lib/time";
import { DocumentStatus } from "../library/document";
import { sectionLocation } from "../library/sectionPath";
import { archivedByValidator } from "../review/archive";
import { sectionPath } from "../sections";
import { insertRecords } from "./records";
import {
  attemptKindValidator,
  isBook,
  newRecordValidator,
  optionalText,
  parseGaps,
  parseScore,
  requiredText,
  STUDY_LIMITS,
  StudyError,
} from "./rules";
import { type StudySection, withScore } from "./scores";
import { findOpenSession, sessionView } from "./view";

async function getOwnBook(ctx: QueryCtx, userId: string, id: string): Promise<Doc<"documents">> {
  const documentId = ctx.db.normalizeId("documents", id);
  const document = documentId ? await ctx.db.get(documentId) : null;
  if (document?.userId !== userId) throw new ConvexError(ErrorMessage.DocumentNotFound);
  if (!isBook(document.kind)) throw new ConvexError(StudyError.NotABook);
  if (document.status !== DocumentStatus.Ready) throw new ConvexError(StudyError.BookNotReady);
  return document;
}

async function getBookSections(
  ctx: QueryCtx,
  document: Doc<"documents">,
  ids: readonly string[],
): Promise<StudySection[]> {
  if (ids.length === 0 || ids.length > STUDY_LIMITS.sectionsPerSession || new Set(ids).size !== ids.length) {
    throw new ConvexError(StudyError.SectionCount);
  }
  const sections: StudySection[] = [];
  for (const id of ids) {
    const sectionId = ctx.db.normalizeId("sections", id);
    const section = sectionId ? await ctx.db.get(sectionId) : null;
    if (section?.documentId !== document._id) throw new ConvexError(ErrorMessage.SectionNotFound);
    sections.push({ sectionId: section._id, location: sectionLocation(await sectionPath(ctx, section)) });
  }
  return sections;
}

async function requireSessionRoom(ctx: QueryCtx, { userId, _id }: Doc<"documents">): Promise<void> {
  const sessions = await ctx.db
    .query("studySessions")
    .withIndex("by_userId_and_documentId_and_startedAt", (q) => q.eq("userId", userId).eq("documentId", _id))
    .take(STUDY_LIMITS.sessionsPerDocument);
  if (sessions.length >= STUDY_LIMITS.sessionsPerDocument) throw new ConvexError(StudyError.TooManyBookSessions);
}

async function closeOpenSession(ctx: MutationCtx, userId: string) {
  const open = await findOpenSession(ctx, userId);
  if (!open) return null;
  await ctx.db.patch(open._id, { finishedAt: nowMs(), currentSectionId: undefined, currentFigureId: undefined });
  return open._id;
}

export const startForUser = internalMutation({
  args: {
    userId: v.string(),
    documentId: v.string(),
    sectionIds: v.array(v.string()),
    goal: v.optional(v.string()),
    by: archivedByValidator,
  },
  handler: async (ctx, { userId, documentId, sectionIds, goal: goalInput, by }) => {
    const document = await getOwnBook(ctx, userId, documentId);
    const sections = await getBookSections(ctx, document, sectionIds);
    const goal = optionalText("goal", goalInput);
    await requireSessionRoom(ctx, document);
    const stoppedSessionId = await closeOpenSession(ctx, userId);
    const id = await ctx.db.insert("studySessions", {
      userId,
      documentId: document._id,
      documentTitle: document.title ?? document.fileName ?? "",
      sections,
      ...(goal === undefined ? {} : { goal }),
      startedAt: nowMs(),
      startedBy: by,
      attemptCount: 0,
    });
    return { id, stoppedSessionId };
  },
});

async function getOpenSession(ctx: QueryCtx, userId: string, id: string): Promise<Doc<"studySessions">> {
  const sessionId = ctx.db.normalizeId("studySessions", id);
  const session = sessionId ? await ctx.db.get(sessionId) : null;
  if (session?.userId !== userId) throw new ConvexError(StudyError.SessionNotFound);
  if (session.finishedAt !== undefined) throw new ConvexError(StudyError.SessionClosed);
  return session;
}

export const recordAttemptForUser = internalMutation({
  args: {
    userId: v.string(),
    sessionId: v.string(),
    sectionId: v.string(),
    kind: attemptKindValidator,
    prompt: v.string(),
    answer: v.string(),
    score: v.number(),
    gaps: v.array(v.string()),
  },
  handler: async (ctx, { userId, sessionId, sectionId, kind, ...input }) => {
    const session = await getOpenSession(ctx, userId, sessionId);
    const section = session.sections.find((candidate) => candidate.sectionId === sectionId);
    if (!section) throw new ConvexError(StudyError.SectionNotInSession);
    if (session.attemptCount >= STUDY_LIMITS.attemptsPerSession) throw new ConvexError(StudyError.TooManyAttempts);
    const score = parseScore(input.score);
    const id = await ctx.db.insert("studyAttempts", {
      userId,
      sessionId: session._id,
      sectionId: section.sectionId,
      kind,
      prompt: requiredText("prompt", input.prompt, STUDY_LIMITS.attemptTextLength),
      answer: input.answer.trim() ? requiredText("answer", input.answer, STUDY_LIMITS.attemptTextLength) : "",
      score,
      gaps: parseGaps(input.gaps),
    });
    await ctx.db.patch(session._id, {
      sections: session.sections.map((row) => (row === section ? withScore(row, kind, score) : row)),
      currentSectionId: section.sectionId,
      attemptCount: session.attemptCount + 1,
    });
    return { id, attemptsLeft: STUDY_LIMITS.attemptsPerSession - session.attemptCount - 1 };
  },
});

export const showFigureForUser = internalMutation({
  args: { userId: v.string(), sessionId: v.string(), figureId: v.optional(v.string()) },
  handler: async (ctx, { userId, sessionId, figureId: id }) => {
    const session = await getOpenSession(ctx, userId, sessionId);
    if (id === undefined) {
      await ctx.db.patch(session._id, { currentFigureId: undefined });
      return { figureId: null };
    }
    const figureId = ctx.db.normalizeId("figures", id);
    const figure = figureId ? await ctx.db.get(figureId) : null;
    if (figure?.userId !== userId) throw new ConvexError(ErrorMessage.FigureNotFound);
    const section = session.sections.find((row) => row.sectionId === figure.sectionId);
    if (!section) throw new ConvexError(StudyError.FigureNotInSession);
    await ctx.db.patch(session._id, { currentFigureId: figure._id, currentSectionId: section.sectionId });
    return { figureId: figure._id };
  },
});

export const finishForUser = internalMutation({
  args: {
    userId: v.string(),
    sessionId: v.string(),
    summary: v.string(),
    nextStep: v.optional(v.string()),
    records: v.array(newRecordValidator),
  },
  handler: async (ctx, { userId, sessionId, records: newRecords, ...input }) => {
    const session = await getOpenSession(ctx, userId, sessionId);
    const nextStep = optionalText("next step", input.nextStep);
    const records = await insertRecords(ctx, session, newRecords);
    await ctx.db.patch(session._id, {
      finishedAt: nowMs(),
      summary: requiredText("summary", input.summary),
      ...(nextStep === undefined ? {} : { nextStep }),
      currentSectionId: undefined,
      currentFigureId: undefined,
    });
    const finished = await ctx.db.get(session._id);
    if (!finished) throw new ConvexError(StudyError.SessionNotFound);
    return { ...sessionView(finished), records };
  },
});
