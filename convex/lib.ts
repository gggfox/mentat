import { v } from "convex/values";
import type { QueryCtx, MutationCtx } from "./_generated/server";

export const Role = {
  Admin: "admin",
  Member: "member",
} as const;

export type Role = (typeof Role)[keyof typeof Role];

export const roleValidator = v.union(
  v.literal(Role.Admin),
  v.literal(Role.Member)
);

export const ErrorMessage = {
  NotAuthenticated: "Not authenticated",
  NotAuthorized: "Not authorized",
  UserNotFound: "No user has this email",
  ItemNotFound: "Item not found",
  TripNotFound: "Trip not found",
  TripItemNotFound: "Trip item not found",
  HabitNotFound: "Habit not found",
  HabitEntryNotFound: "Entry not found",
  WeightEntryNotFound: "Weight entry not found",
  DocumentNotFound: "Document not found",
  InvalidLink: "Enter a web link that starts with http or https",
  NoteRequired: "Add a note. This platform blocks the app, so the note is the text",
  DocumentNotFailed: "Only a failed Document can try again",
  DocumentHasNoText: "The Document has no text yet",
  PictureFileMissing: "The uploaded picture file is missing",
  PictureTypeNotAllowed: "Use a PNG, JPEG, WebP, or GIF picture",
  PictureTooLarge: "The picture is larger than 5 MB",
  FactNotFound: "Fact not found",
  CardNotFound: "Card not found",
  CardPaused: "Unpause the Card before you grade it",
  InvalidDayStart: "The start of the day must be in the last 25 hours",
  SectionNotFound: "Section not found",
  AccessTokenNotFound: "Access token not found",
  AccessTokenNameRequired: "Enter a name for the access token",
  TooManyAccessTokens: "Revoke an access token before you create a new one",
} as const;

export type ErrorMessage = (typeof ErrorMessage)[keyof typeof ErrorMessage];

export async function requireUser(
  ctx: QueryCtx | MutationCtx
): Promise<string> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error(ErrorMessage.NotAuthenticated);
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
  return userRole?.role ?? Role.Member;
}

/** Refuses a user who is not an admin. Use it for the features that cost money. */
export async function requireAdmin(
  ctx: QueryCtx | MutationCtx
): Promise<string> {
  return await requireAdminRole(ctx, await requireUser(ctx));
}

export async function requireAdminRole(
  ctx: QueryCtx | MutationCtx,
  userId: string
): Promise<string> {
  const role = await getRole(ctx, userId);
  if (role !== Role.Admin) throw new Error(ErrorMessage.NotAuthorized);
  return userId;
}
