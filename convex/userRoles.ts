import { v } from "convex/values";
import { components } from "./_generated/api";
import { internalMutation, query } from "./_generated/server";
import { ErrorMessage, getRole, roleValidator } from "./lib";

/**
 * Gets the Role of the current user.
 * Returns null when no user is signed in.
 */
export const getCurrent = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    return await getRole(ctx, identity.subject);
  },
});

/**
 * Sets the Role of the user who has the given email.
 * Run it from the Convex CLI:
 *   npx convex run userRoles:setRole '{"email": "you@example.com", "role": "admin"}'
 */
export const setRole = internalMutation({
  args: {
    email: v.string(),
    role: roleValidator,
  },
  handler: async (ctx, { email, role }) => {
    const user = await ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: "user",
      where: [{ field: "email", value: email.trim().toLowerCase() }],
    });
    if (!user) throw new Error(`${ErrorMessage.UserNotFound}: ${email}`);
    const userId: string = user._id;

    const userRole = await ctx.db
      .query("userRoles")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    if (userRole) {
      await ctx.db.patch(userRole._id, { role });
    } else {
      await ctx.db.insert("userRoles", { userId, role });
    }
    return { userId, role };
  },
});
