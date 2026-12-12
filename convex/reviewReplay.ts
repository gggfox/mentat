import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { requireUser } from "./lib";
import { nowMs } from "./lib/time";
import { MAX_CLOCK_SKEW_MS, MAX_REPLAY_REVIEWS } from "./review/replayLimits";
import { gradeSchedule } from "./review/schedule";
import { gradeValidator } from "./review/validators";

export const ReplayStatus = {
  Applied: "applied",
  Stale: "stale",
  Duplicate: "duplicate",
  Skipped: "skipped",
} as const;

export type ReplayStatus = (typeof ReplayStatus)[keyof typeof ReplayStatus];

export const ReplayError = {
  TooManyReviews: `A replay has at most ${MAX_REPLAY_REVIEWS} Reviews`,
} as const;

const replayReviewValidator = v.object({
  cardId: v.id("cards"),
  grade: gradeValidator,
  reviewedAt: v.number(),
});

export const replay = mutation({
  args: { reviews: v.array(replayReviewValidator) },
  handler: async (ctx, { reviews }) => {
    const userId = await requireUser(ctx);
    if (reviews.length > MAX_REPLAY_REVIEWS) throw new Error(ReplayError.TooManyReviews);

    const now = nowMs();
    const statuses: ReplayStatus[] = reviews.map(() => ReplayStatus.Skipped);
    const order = reviews
      .map((_, index) => index)
      .sort((a, b) => (reviews[a]?.reviewedAt ?? 0) - (reviews[b]?.reviewedAt ?? 0) || a - b);

    for (const index of order) {
      const review = reviews[index];
      if (!review || review.reviewedAt > now + MAX_CLOCK_SKEW_MS) continue;
      const card = await ctx.db.get(review.cardId);
      if (card?.userId !== userId || card.paused) continue;

      const saved = await ctx.db
        .query("reviews")
        .withIndex("by_cardId", (q) => q.eq("cardId", review.cardId))
        .collect();
      if (saved.some((entry) => entry.reviewedAt === review.reviewedAt)) {
        statuses[index] = ReplayStatus.Duplicate;
        continue;
      }

      const lastReviewAt = card.schedule.lastReviewAt;
      const stale = lastReviewAt !== null && review.reviewedAt <= lastReviewAt;
      if (!stale) {
        const schedule = await gradeSchedule(card.schedule, card._id, review.grade, review.reviewedAt);
        await ctx.db.patch(card._id, { schedule });
      }
      await ctx.db.insert("reviews", {
        userId,
        cardId: card._id,
        grade: review.grade,
        reviewedAt: review.reviewedAt,
        stateBefore: card.schedule.state,
      });
      statuses[index] = stale ? ReplayStatus.Stale : ReplayStatus.Applied;
    }
    return statuses;
  },
});
