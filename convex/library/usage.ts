import { v } from "convex/values";

/** The type of work that a usage event records. */
export const UsageKind = {
  Indexing: "indexing",
  Search: "search",
} as const;

export type UsageKind = (typeof UsageKind)[keyof typeof UsageKind];

export const usageKindValidator = v.union(
  v.literal(UsageKind.Indexing),
  v.literal(UsageKind.Search)
);

/** A search question is cut to this length before the app stores it. */
export const MAX_STORED_QUESTION_LENGTH = 200;
