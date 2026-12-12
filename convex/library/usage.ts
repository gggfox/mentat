import { v } from "convex/values";

/**
 * The type of work that a usage event records. Tagging is one LLM Tag selection of a Document.
 * Vision is one picture description.
 * FactProposals is one LLM run that proposes Facts, and FactTagging is one LLM Tag selection for Fact proposals.
 * Ocr is one OCR call for a batch of pages of a scanned PDF.
 */
export const UsageKind = {
  Indexing: "indexing",
  Search: "search",
  Tagging: "tagging",
  Vision: "vision",
  FactProposals: "factProposals",
  FactTagging: "factTagging",
  Ocr: "ocr",
} as const;

export type UsageKind = (typeof UsageKind)[keyof typeof UsageKind];

export const usageKindValidator = v.union(
  v.literal(UsageKind.Indexing),
  v.literal(UsageKind.Search),
  v.literal(UsageKind.Tagging),
  v.literal(UsageKind.Vision),
  v.literal(UsageKind.FactProposals),
  v.literal(UsageKind.FactTagging),
  v.literal(UsageKind.Ocr),
);

export const REVIEW_USAGE_KINDS: readonly UsageKind[] = [UsageKind.FactProposals, UsageKind.FactTagging];

/** A search question is cut to this length before the app stores it. */
export const MAX_STORED_QUESTION_LENGTH = 200;
