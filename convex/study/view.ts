import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { archivedByName } from "../review/archive";
import { STUDY_LIMITS } from "./rules";
import { sectionScores } from "./scores";

type SessionState = "open" | "finished" | "stopped";

function sessionState({ finishedAt, summary }: Doc<"studySessions">): SessionState {
  if (finishedAt === undefined) return "open";
  return summary === undefined ? "stopped" : "finished";
}

export function sessionView(session: Doc<"studySessions">) {
  return {
    id: session._id,
    documentId: session.documentId,
    documentTitle: session.documentTitle,
    state: sessionState(session),
    goal: session.goal ?? null,
    startedAt: session.startedAt,
    startedBy: archivedByName(session.startedBy),
    finishedAt: session.finishedAt ?? null,
    summary: session.summary ?? null,
    nextStep: session.nextStep ?? null,
    sections: session.sections.map(sectionScores),
  };
}

export function recordView(record: Doc<"learningRecords">) {
  return {
    id: record._id,
    documentId: record.documentId ?? null,
    sectionId: record.sectionId ?? null,
    location: record.location ?? null,
    kind: record.kind,
    text: record.text,
    evidence: record.evidence ?? null,
    savedAt: record._creationTime,
  };
}

export async function findOpenSession(ctx: QueryCtx, userId: string): Promise<Doc<"studySessions"> | null> {
  return await ctx.db
    .query("studySessions")
    .withIndex("by_userId_and_finishedAt", (q) => q.eq("userId", userId).eq("finishedAt", undefined))
    .first();
}

export async function newestSessions(ctx: QueryCtx, userId: string, documentId?: Id<"documents">) {
  const sessions = ctx.db.query("studySessions");
  const own =
    documentId === undefined
      ? sessions.withIndex("by_userId_and_startedAt", (q) => q.eq("userId", userId))
      : sessions.withIndex("by_userId_and_documentId_and_startedAt", (q) =>
          q.eq("userId", userId).eq("documentId", documentId),
        );
  return await own.order("desc").take(STUDY_LIMITS.scannedSessions);
}

export async function activeRecords(
  ctx: QueryCtx,
  userId: string,
  options: { documentId?: Id<"documents">; limit: number },
) {
  const { documentId, limit } = options;
  const records = ctx.db.query("learningRecords");
  const active =
    documentId === undefined
      ? records.withIndex("by_userId_and_supersededBy", (q) => q.eq("userId", userId).eq("supersededBy", undefined))
      : records.withIndex("by_userId_and_documentId_and_supersededBy", (q) =>
          q.eq("userId", userId).eq("documentId", documentId).eq("supersededBy", undefined),
        );
  return (await active.order("desc").take(limit)).map(recordView);
}

export function lastNextStep(newestFirst: readonly Doc<"studySessions">[]): string | null {
  return newestFirst.find((session) => session.nextStep !== undefined)?.nextStep ?? null;
}
