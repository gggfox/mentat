import { v } from "convex/values";
import type { QueryCtx, MutationCtx } from "./_generated/server";
import {
  MAX_FLAG_REASON_LENGTH,
  MAX_PROPOSALS_PER_DOCUMENT,
  MAX_RUNS_PER_DOCUMENT,
  REVIEW_DAILY_BUDGET_USD,
} from "./review/proposalRules";

export const Role = {
  Admin: "admin",
  Member: "member",
} as const;

export type Role = (typeof Role)[keyof typeof Role];

export const roleValidator = v.union(v.literal(Role.Admin), v.literal(Role.Member));

export const ErrorMessage = {
  NotAuthenticated: "Not authenticated",
  NotAuthorized: "Not authorized",
  InvalidPinnedTabs: "Pin four different sections",
  UserNotFound: "No user has this email",
  ItemNotFound: "Item not found",
  TripNotFound: "Trip not found",
  TripItemNotFound: "Trip item not found",
  HabitNotFound: "Habit not found",
  HabitEntryNotFound: "Entry not found",
  WeightEntryNotFound: "Weight entry not found",
  WeightDateInFuture: "The date of a weight entry cannot be in the future",
  DocumentNotFound: "Document not found",
  InvalidLink: "Enter a web link that starts with http or https",
  NoteRequired: "Add a note. This platform blocks the app, so the note is the text",
  DocumentNotFailed: "Only a failed Document can try again",
  DocumentNotRefreshable: "Only a ready web page Document can refresh",
  DocumentHasNoText: "The Document has no text yet",
  PictureFileMissing: "The uploaded picture file is missing",
  PictureTypeNotAllowed: "Use a PNG, JPEG, WebP, or GIF picture",
  PictureTooLarge: "The picture is larger than 5 MB",
  FactNotFound: "Fact not found",
  FactArchived: "This Fact is in the Archive. Restore it first",
  FactNotArchived: "This Fact is not in the Archive",
  CardNotFound: "Card not found",
  CardPaused: "Unpause the Card before you grade it",
  GradeEasierThanSuggested: "The final grade cannot be easier than the suggested grade",
  InvalidDayStart: "The start of the day must be in the last 25 hours",
  SectionNotFound: "Section not found",
  FigureNotFound: "Figure not found",
  BookFileMissing: "The uploaded book file is missing",
  BookUploadClosed: "This book does not accept pictures now",
  BookUploadIncomplete: "Some pictures are missing. Choose the same book again to continue",
  AccessTokenNotFound: "Access token not found",
  AccessTokenNameRequired: "Enter a name for the access token",
  TooManyAccessTokens: "Revoke an access token before you create a new one",
  OAuthRequestNotFound: "This sign-in request is not valid or has expired. Start the connection again",
  OAuthGrantNotFound: "This connected client does not exist",
  ReviewBudgetUsedUp: `The $${REVIEW_DAILY_BUDGET_USD} daily limit for review LLM work is used up. It starts again at 00:00 UTC.`,
  ProposalRunInProgress: "The LLM is already making Facts for this Document",
  TooManyProposals: `A Document can have at most ${MAX_PROPOSALS_PER_DOCUMENT} Fact proposals`,
  TooManyProposalRuns: `A Document can have at most ${MAX_RUNS_PER_DOCUMENT} Fact proposal runs`,
  ProposalNotFound: "Fact proposal not found",
  ProposalNotOpen: "This Fact proposal is already closed",
  FlagReasonRequired: "Write why the proposal is wrong",
  FlagReasonTooLong: `A Flag reason has at most ${MAX_FLAG_REASON_LENGTH} characters`,
} as const;

export type ErrorMessage = (typeof ErrorMessage)[keyof typeof ErrorMessage];

export async function requireUser(ctx: QueryCtx | MutationCtx): Promise<string> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error(ErrorMessage.NotAuthenticated);
  return identity.subject;
}

/** Gets the Role of a user. A user with no Role is a member. */
export async function getRole(ctx: QueryCtx | MutationCtx, userId: string): Promise<Role> {
  const userRole = await ctx.db
    .query("userRoles")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();
  return userRole?.role ?? Role.Member;
}

/** Refuses a user who is not an admin. Use it for the features that cost money. */
export async function requireAdmin(ctx: QueryCtx | MutationCtx): Promise<string> {
  return await requireAdminRole(ctx, await requireUser(ctx));
}

export async function requireAdminRole(ctx: QueryCtx | MutationCtx, userId: string): Promise<string> {
  const role = await getRole(ctx, userId);
  if (role !== Role.Admin) throw new Error(ErrorMessage.NotAuthorized);
  return userId;
}
