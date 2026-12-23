import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { ErrorMessage, getRole, requireUser, Role } from "./lib";
import { ADMIN_ONLY_SECTIONS, isTabSectionId, PINNED_COUNT } from "./lib/tabSections";

export const getPinned = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const saved = await ctx.db
      .query("tabPreferences")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    return saved?.pinned ?? null;
  },
});

export const setPinned = mutation({
  args: { pinned: v.array(v.string()) },
  handler: async (ctx, { pinned }) => {
    const userId = await requireUser(ctx);
    if (pinned.length !== PINNED_COUNT || new Set(pinned).size !== PINNED_COUNT || !pinned.every(isTabSectionId)) {
      throw new Error(ErrorMessage.InvalidPinnedTabs);
    }
    if (pinned.some((id) => ADMIN_ONLY_SECTIONS.some((adminId) => adminId === id))) {
      if ((await getRole(ctx, userId)) !== Role.Admin) throw new Error(ErrorMessage.NotAuthorized);
    }
    const saved = await ctx.db
      .query("tabPreferences")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    if (saved) await ctx.db.patch(saved._id, { pinned });
    else await ctx.db.insert("tabPreferences", { userId, pinned });
  },
});
