import { v } from "convex/values";

/**
 * The type of work that a usage event records. Tagging is one LLM Tag selection of a Document.
 * FactProposals is one LLM run that proposes Facts, and FactTagging is one LLM Tag selection for Fact proposals.
 */
export const UsageKind = {
  Indexing: "indexing",
  Search: "search",
  Tagging: "tagging",
  FactProposals: "factProposals",
  FactTagging: "factTagging",
} as const;

export type UsageKind = (typeof UsageKind)[keyof typeof UsageKind];

export const usageKindValidator = v.union(
  v.literal(UsageKind.Indexing),
  v.literal(UsageKind.Search),
  v.literal(UsageKind.Tagging),
  v.literal(UsageKind.FactProposals),
  v.literal(UsageKind.FactTagging)
);

/** The usage kinds of review LLM work. The daily review budget counts only these. */
export const REVIEW_USAGE_KINDS: readonly UsageKind[] = [
  UsageKind.FactProposals,
  UsageKind.FactTagging,
];

/** A search question is cut to this length before the app stores it. */
export const MAX_STORED_QUESTION_LENGTH = 200;
