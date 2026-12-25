import { v } from "convex/values";

/** The type of thing that a Document holds. */
export const DocumentKind = {
  WebPage: "webPage",
  Picture: "picture",
  BlockedLink: "blockedLink",
  Pdf: "pdf",
  YouTube: "youtube",
  Audio: "audio",
  Written: "written",
  Epub: "epub",
} as const;

export type DocumentKind = (typeof DocumentKind)[keyof typeof DocumentKind];

export const documentKindValidator = v.union(
  v.literal(DocumentKind.WebPage),
  v.literal(DocumentKind.BlockedLink),
  v.literal(DocumentKind.Pdf),
  v.literal(DocumentKind.Picture),
  v.literal(DocumentKind.YouTube),
  v.literal(DocumentKind.Audio),
  v.literal(DocumentKind.Written),
  v.literal(DocumentKind.Epub),
);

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

export type DocumentStatus = (typeof DocumentStatus)[keyof typeof DocumentStatus];

export const documentStatusValidator = v.union(
  v.literal(DocumentStatus.Pending),
  v.literal(DocumentStatus.Ready),
  v.literal(DocumentStatus.Failed),
);

/** The maximum length of the note that the user adds to a Document. */
export const MAX_NOTE_LENGTH = 2000;

export const MAX_LISTED_SECTIONS = 500;

export const ProgressStage = {
  Uploading: "uploading",
  Reading: "reading",
  Extracting: "extracting",
  Embedding: "embedding",
  Ocr: "ocr",
} as const;

export type ProgressStage = (typeof ProgressStage)[keyof typeof ProgressStage];

/** The progress of the background work. `done` and `total` count pictures, pages or Chunks, by stage. */
export const progressValidator = v.object({
  stage: v.union(
    v.literal(ProgressStage.Uploading),
    v.literal(ProgressStage.Reading),
    v.literal(ProgressStage.Extracting),
    v.literal(ProgressStage.Embedding),
    v.literal(ProgressStage.Ocr),
  ),
  done: v.number(),
  total: v.number(),
});
