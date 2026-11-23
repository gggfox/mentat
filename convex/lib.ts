import { v, type Infer } from "convex/values";
import type { QueryCtx, MutationCtx } from "./_generated/server";

export const roleValidator = v.union(v.literal("admin"), v.literal("member"));

export type Role = Infer<typeof roleValidator>;

export async function requireUser(
  ctx: QueryCtx | MutationCtx
): Promise<string> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Not authenticated");
  return identity.subject;
}

/** Gets the Role of a user. A user with no Role is a member. */
export async function getRole(
  ctx: QueryCtx | MutationCtx,
  userId: string
): Promise<Role> {
  const userRole = await ctx.db
    .query("userRoles")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();
  return userRole?.role ?? "member";
}

/** Refuses a user who is not an admin. Use it for the features that cost money. */
export async function requireAdmin(
  ctx: QueryCtx | MutationCtx
): Promise<string> {
  const userId = await requireUser(ctx);
  const role = await getRole(ctx, userId);
  if (role !== "admin") throw new Error("Not authorized");
  return userId;
}
