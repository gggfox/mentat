import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { MAX_TAGS, cleanTagName, tagKey } from "./library/tag";
import { setFactTagNames } from "./tags";

export const MOVE_FACT_TAGS_BATCH = 100;

export function cleanLegacyTagNames(names: readonly string[]): string[] {
  const cleaned: string[] = [];
  const keys = new Set<string>();
  for (const name of names.map(cleanTagName)) {
    const key = tagKey(name);
    if (!name || keys.has(key)) continue;
    keys.add(key);
    cleaned.push(name);
  }
  return cleaned.slice(0, MAX_TAGS);
}

export const moveFactTags = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db
      .query("facts")
      .paginate({ cursor: cursor ?? null, numItems: MOVE_FACT_TAGS_BATCH });
    let moved = 0;
    for (const fact of page.page) {
      if (fact.tags === undefined) continue;
      const link = await ctx.db
        .query("factTags")
        .withIndex("by_factId_and_position", (q) => q.eq("factId", fact._id))
        .first();
      const names = cleanLegacyTagNames(fact.tags);
      if (!link && names.length > 0) {
        await setFactTagNames(ctx, fact.userId, fact._id, names);
      }
      await ctx.db.patch(fact._id, { tags: undefined });
      moved++;
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.moveFactTags, {
        cursor: page.continueCursor,
      });
    }
    return { moved, isDone: page.isDone };
  },
});
