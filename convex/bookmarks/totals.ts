import type { MutationCtx } from "../_generated/server";

type Totals = { bookmarks: number; history: number };

async function findTotals(ctx: MutationCtx, userId: string) {
  return await ctx.db
    .query("bookmarkTotals")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();
}

export async function getTotals(ctx: MutationCtx, userId: string): Promise<Totals> {
  const row = await findTotals(ctx, userId);
  return { bookmarks: row?.bookmarks ?? 0, history: row?.history ?? 0 };
}

export async function changeTotals(ctx: MutationCtx, userId: string, change: Partial<Totals>): Promise<void> {
  const row = await findTotals(ctx, userId);
  const next = {
    bookmarks: Math.max(0, (row?.bookmarks ?? 0) + (change.bookmarks ?? 0)),
    history: Math.max(0, (row?.history ?? 0) + (change.history ?? 0)),
  };
  if (row) await ctx.db.patch(row._id, next);
  else await ctx.db.insert("bookmarkTotals", { userId, ...next });
}
