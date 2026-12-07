import { v } from "convex/values";

/** The type of thing that a Document holds. Version 1 has web pages only. */
export const DocumentKind = {
  WebPage: "webPage",
} as const;

export type DocumentKind = (typeof DocumentKind)[keyof typeof DocumentKind];

export const documentKindValidator = v.literal(DocumentKind.WebPage);

/**
 * The state of the background work on a Document: text extraction, then indexing.
 * pending: the background work did not finish yet.
 * ready: the text is in file storage, and the Chunks have vectors.
 * failed: the extraction stopped. The `error` field holds the cause.
 */
export const DocumentStatus = {
  Pending: "pending",
  Ready: "ready",
  Failed: "failed",
} as const;

export type DocumentStatus =
  (typeof DocumentStatus)[keyof typeof DocumentStatus];

export const documentStatusValidator = v.union(
  v.literal(DocumentStatus.Pending),
  v.literal(DocumentStatus.Ready),
  v.literal(DocumentStatus.Failed)
);

/** The maximum length of the note that the user adds to a Document. */
export const MAX_NOTE_LENGTH = 2000;

export const MAX_LISTED_SECTIONS = 500;
