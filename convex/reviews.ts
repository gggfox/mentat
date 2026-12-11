import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireUser } from "./lib";
import { dayIndex, dayStartOf, MAX_STREAK_DAYS, streakLength } from "./review/streak";
import { nowMs } from "./lib/time";

/** The count of days in a row with at least one Review. */
export const streak = query({
  args: { tzOffsetMinutes: v.number() },
  handler: async (ctx, { tzOffsetMinutes }) => {
    const userId = await requireUser(ctx);
    const now = nowMs();
    const today = dayIndex(now, tzOffsetMinutes);
    const times: number[] = [];
    let upper = now + 1;
    for (let i = 0; i < MAX_STREAK_DAYS; i++) {
      const review = await ctx.db
        .query("reviews")
        .withIndex("by_userId_and_reviewedAt", (q) => q.eq("userId", userId).lt("reviewedAt", upper))
        .order("desc")
        .first();
      if (!review) break;
      times.push(review.reviewedAt);
      const day = dayIndex(review.reviewedAt, tzOffsetMinutes);
      if (day < today - 1 && i === 0) break;
      upper = dayStartOf(day, tzOffsetMinutes);
    }
    return streakLength(times, now, tzOffsetMinutes);
  },
});
