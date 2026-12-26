import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { internalQuery, query, type QueryCtx } from "../_generated/server";
import { ErrorMessage, requireAdmin } from "../lib";
import { STUDY_LIMITS } from "./rules";
import { sectionProgress } from "./scores";
import { activeRecords, findOpenSession, lastNextStep, newestSessions, sessionView } from "./view";

async function lastAttempts(ctx: QueryCtx, session: Doc<"studySessions"> | undefined) {
  if (!session) return [];
  const newest = await ctx.db
    .query("studyAttempts")
    .withIndex("by_sessionId", (q) => q.eq("sessionId", session._id))
    .order("desc")
    .take(STUDY_LIMITS.historyAttempts);
  return newest.reverse().map(({ sectionId, kind, prompt, score, gaps }) => ({ sectionId, kind, prompt, score, gaps }));
}

export const historyForUser = internalQuery({
  args: { userId: v.string(), documentId: v.optional(v.string()), limit: v.number() },
  handler: async (ctx, { userId, documentId: id, limit }) => {
    const documentId = id === undefined ? undefined : ctx.db.normalizeId("documents", id);
    if (documentId === null) throw new ConvexError(ErrorMessage.DocumentNotFound);
    const sessions = await newestSessions(ctx, userId, documentId);
    if (documentId && sessions.length === 0) {
      const document = await ctx.db.get(documentId);
      if (document?.userId !== userId) throw new ConvexError(ErrorMessage.DocumentNotFound);
    }
    const sections = sectionProgress(sessions);
    const shown = Math.max(1, Math.min(limit, STUDY_LIMITS.historySessions));
    const recordLimit = STUDY_LIMITS.historyRecords;
    return {
      nextStep: lastNextStep(sessions),
      sections: sections.slice(0, STUDY_LIMITS.historySections),
      moreSections: sections.length > STUDY_LIMITS.historySections,
      records: await activeRecords(ctx, userId, { ...(documentId ? { documentId } : {}), limit: recordLimit }),
      sessions: sessions.slice(0, shown).map(sessionView),
      lastSessionAttempts: await lastAttempts(ctx, sessions[0]),
    };
  },
});

export const books = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireAdmin(ctx);
    const byBook = new Map<Id<"documents">, Doc<"studySessions">[]>();
    for (const session of await newestSessions(ctx, userId)) {
      byBook.set(session.documentId, [...(byBook.get(session.documentId) ?? []), session]);
    }
    return [...byBook].slice(0, STUDY_LIMITS.books).flatMap(([documentId, sessions]) => {
      const [last] = sessions;
      if (!last) return [];
      return [
        {
          documentId,
          title: last.documentTitle,
          lastSession: sessionView(last),
          nextStep: lastNextStep(sessions),
          weakCount: sectionProgress(sessions).filter((section) => section.weak).length,
        },
      ];
    });
  },
});

export const book = query({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const userId = await requireAdmin(ctx);
    const sessions = await newestSessions(ctx, userId, documentId);
    return {
      sections: sectionProgress(sessions),
      records: await activeRecords(ctx, userId, { documentId, limit: STUDY_LIMITS.recordsPerDocument }),
    };
  },
});

async function currentFigure(ctx: QueryCtx, { userId, currentFigureId }: Doc<"studySessions">) {
  const figure = currentFigureId ? await ctx.db.get(currentFigureId) : null;
  const url = figure?.userId === userId ? await ctx.storage.getUrl(figure.fileId) : null;
  if (!figure || !url) return null;
  const { _id, caption, order, width, height } = figure;
  return { id: _id, caption, number: order, width, height, url };
}

export const current = query({
  args: {},
  handler: async (ctx) => {
    const session = await findOpenSession(ctx, await requireAdmin(ctx));
    if (!session) return null;
    return {
      ...sessionView(session),
      currentSectionId: session.currentSectionId ?? null,
      figure: await currentFigure(ctx, session),
    };
  },
});
