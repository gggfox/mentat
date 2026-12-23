import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { ErrorMessage, requireUser } from "./lib";
import { renderClozeAnswer, renderClozeQuestion } from "./review/cloze";
import { CardDirection } from "./review/fact";
import { toFactView } from "./facts";
import { getFactTagNames } from "./tags";
import { gradeSchedule, resetSchedule } from "./review/schedule";
import { isEasier, ReviewSource } from "./review/voiceGrade";
import { type Grade, gradeValidator, ScheduleState } from "./review/validators";
import { nowMs } from "./lib/time";

export const NEW_CARDS_PER_DAY = 20;
export const DUE_CARDS_PER_DAY = 100;
const MAX_DAY_LENGTH_MS = 25 * 60 * 60 * 1000;

type State = (typeof ScheduleState)[keyof typeof ScheduleState];

async function getOwnCard(ctx: QueryCtx | MutationCtx, userId: string, id: Id<"cards">): Promise<Doc<"cards">> {
  const card = await ctx.db.get(id);
  if (card?.userId !== userId) throw new Error(ErrorMessage.CardNotFound);
  return card;
}

type VoiceReview = { suggestedGrade: Grade; answerTranscript?: string | undefined };

async function gradeOwnCard(ctx: MutationCtx, userId: string, id: Id<"cards">, grade: Grade, voice?: VoiceReview) {
  const card = await getOwnCard(ctx, userId, id);
  if (card.paused) throw new Error(ErrorMessage.CardPaused);

  const now = nowMs();
  const schedule = await gradeSchedule(card.schedule, id, grade, now);
  await ctx.db.patch(id, { schedule });
  await ctx.db.insert("reviews", {
    userId,
    cardId: id,
    grade,
    reviewedAt: now,
    stateBefore: card.schedule.state,
    ...(voice
      ? {
          source: ReviewSource.Mcp,
          suggestedGrade: voice.suggestedGrade,
          ...(voice.answerTranscript === undefined ? {} : { answerTranscript: voice.answerTranscript }),
        }
      : {}),
  });
  return { dueAt: schedule.dueAt };
}

/** Grades a Card, saves the Review, and sets the next time that the Card is Due. */
export const grade = mutation({
  args: { id: v.id("cards"), grade: gradeValidator },
  handler: async (ctx, { id, grade }) => await gradeOwnCard(ctx, await requireUser(ctx), id, grade),
});

export const gradeForUser = internalMutation({
  args: {
    userId: v.string(),
    cardId: v.string(),
    suggestedGrade: gradeValidator,
    finalGrade: gradeValidator,
    answerTranscript: v.optional(v.string()),
  },
  handler: async (ctx, { userId, cardId, suggestedGrade, finalGrade, answerTranscript }) => {
    if (isEasier(finalGrade, suggestedGrade)) throw new ConvexError(ErrorMessage.GradeEasierThanSuggested);
    const id = ctx.db.normalizeId("cards", cardId);
    if (!id) throw new Error(ErrorMessage.CardNotFound);
    return await gradeOwnCard(ctx, userId, id, finalGrade, { suggestedGrade, answerTranscript });
  },
});

/** Takes a Card out of the review queue. It keeps its schedule. */
export const pause = mutation({
  args: { id: v.id("cards") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    await getOwnCard(ctx, userId, id);
    await ctx.db.patch(id, { paused: true });
  },
});

/** Puts a Paused Card back into the review queue. */
export const unpause = mutation({
  args: { id: v.id("cards") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    await getOwnCard(ctx, userId, id);
    await ctx.db.patch(id, { paused: false });
  },
});

/** Makes a Card new again. Its Reviews stay. */
export const reset = mutation({
  args: { id: v.id("cards") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const card = await getOwnCard(ctx, userId, id);
    const schedule = await resetSchedule(card.schedule, id, nowMs());
    await ctx.db.patch(id, { schedule });
  },
});

function queueCards(ctx: QueryCtx, userId: string, state: State, now: number, limit: number) {
  if (limit <= 0) return Promise.resolve([]);
  return ctx.db
    .query("cards")
    .withIndex("by_userId_and_archived_and_paused_and_state_and_dueAt", (q) =>
      q
        .eq("userId", userId)
        .eq("archived", undefined)
        .eq("paused", false)
        .eq("schedule.state", state)
        .lte("schedule.dueAt", now),
    )
    .take(limit);
}

function cardSides(card: Doc<"cards">, fact: Doc<"facts">) {
  if (card.clozeIndex !== undefined) {
    const extra = fact.back ? `\n\n${fact.back}` : "";
    return {
      prompt: renderClozeQuestion(fact.front, card.clozeIndex),
      answer: renderClozeAnswer(fact.front, card.clozeIndex) + extra,
    };
  }
  const reverse = card.direction === CardDirection.BackToFront;
  return { prompt: reverse ? fact.back : fact.front, answer: reverse ? fact.front : fact.back };
}

async function loadQueue(ctx: QueryCtx, userId: string, dayStart: number) {
  const now = nowMs();
  if (dayStart > now || now - dayStart > MAX_DAY_LENGTH_MS) {
    throw new Error(ErrorMessage.InvalidDayStart);
  }

  const reviewsToday = await ctx.db
    .query("reviews")
    .withIndex("by_userId_and_reviewedAt", (q) => q.eq("userId", userId).gte("reviewedAt", dayStart))
    .collect();
  const startedNew = new Set<Id<"cards">>();
  for (const review of reviewsToday) {
    if (review.stateBefore === ScheduleState.New) startedNew.add(review.cardId);
  }
  const startedDue = new Set<Id<"cards">>();
  for (const review of reviewsToday) {
    if (!startedNew.has(review.cardId)) startedDue.add(review.cardId);
  }

  const newCards = await queueCards(ctx, userId, ScheduleState.New, now, NEW_CARDS_PER_DAY - startedNew.size);

  const candidateLimit = DUE_CARDS_PER_DAY + NEW_CARDS_PER_DAY;
  const candidates = (
    await Promise.all(
      [ScheduleState.Learning, ScheduleState.Review, ScheduleState.Relearning].map((state) =>
        queueCards(ctx, userId, state, now, candidateLimit),
      ),
    )
  )
    .flat()
    .sort((a, b) => a.schedule.dueAt - b.schedule.dueAt);
  let dueRemaining = DUE_CARDS_PER_DAY - startedDue.size;
  const dueCards = candidates.filter((card) => {
    if (startedNew.has(card._id) || startedDue.has(card._id)) return true;
    if (dueRemaining <= 0) return false;
    dueRemaining--;
    return true;
  });

  const facts = new Map<Id<"facts">, Doc<"facts">>();
  for (const card of [...newCards, ...dueCards]) {
    if (facts.has(card.factId)) continue;
    const fact = await ctx.db.get(card.factId);
    if (fact) facts.set(card.factId, fact);
  }
  const tagNames = new Map<Id<"facts">, string[]>();
  for (const fact of facts.values()) {
    tagNames.set(fact._id, await getFactTagNames(ctx, fact._id));
  }
  const toQueueCards = (cards: Doc<"cards">[]) =>
    cards.flatMap((card) => {
      const fact = facts.get(card.factId);
      if (!fact || fact.archivedAt !== undefined) return [];
      return [
        {
          cardId: card._id,
          factId: card.factId,
          direction: card.direction,
          ...cardSides(card, fact),
          multipleChoice:
            fact.choices && fact.answerIndex !== undefined
              ? {
                  choices: fact.choices,
                  answerIndex: fact.answerIndex,
                  explanation: fact.explanation,
                }
              : undefined,
          tags: tagNames.get(card.factId) ?? [],
          source: fact.source,
          state: card.schedule.state,
          dueAt: card.schedule.dueAt,
        },
      ];
    });
  return {
    newCards: toQueueCards(newCards),
    dueCards: toQueueCards(dueCards),
  };
}

/**
 * The review queue of today: new Cards and Due Cards, with their Facts. Paused Cards are not in it.
 * A day has at most NEW_CARDS_PER_DAY new Cards and DUE_CARDS_PER_DAY other Cards.
 * A Card that the user graded today stays in the queue while it is Due, and counts once.
 * `dayStart` is the start of the day of the user, in milliseconds.
 */
export const due = query({
  args: { dayStart: v.number() },
  handler: async (ctx, { dayStart }) => await loadQueue(ctx, await requireUser(ctx), dayStart),
});

export const MAX_DUE_CARDS = 100;

/** The Due Cards of one user with their Facts, for the MCP server. Due Cards come before new Cards. */
export const listDueForUser = internalQuery({
  args: { userId: v.string(), dayStart: v.number(), limit: v.number() },
  handler: async (ctx, { userId, dayStart, limit }) => {
    const { newCards, dueCards } = await loadQueue(ctx, userId, dayStart);
    const cards = [...dueCards, ...newCards].slice(0, Math.min(limit, MAX_DUE_CARDS));
    return await Promise.all(
      cards.map(async (card) => {
        const fact = await ctx.db.get(card.factId);
        return {
          cardId: card.cardId,
          direction: card.direction,
          state: card.state,
          dueAt: card.dueAt,
          prompt: card.prompt,
          answer: card.answer,
          fact: fact ? await toFactView(ctx, fact) : null,
        };
      }),
    );
  },
});
