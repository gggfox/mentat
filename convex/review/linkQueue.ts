import { v, type Infer } from "convex/values";
import { cleanUrl } from "../library/cleanUrl";
import { parseYoutubeLink, youtubeWatchUrl } from "../library/linkKind";

export const LinkKind = {
  YouTube: "youtube",
  Website: "website",
} as const;
export type LinkKind = (typeof LinkKind)[keyof typeof LinkKind];

export const linkKindValidator = v.union(v.literal(LinkKind.YouTube), v.literal(LinkKind.Website));

export const LinkStatus = {
  Queued: "queued",
  InProgress: "inProgress",
  Done: "done",
  Failed: "failed",
} as const;
export type LinkStatus = (typeof LinkStatus)[keyof typeof LinkStatus];

export const linkStatusValidator = v.union(
  v.literal(LinkStatus.Queued),
  v.literal(LinkStatus.InProgress),
  v.literal(LinkStatus.Done),
  v.literal(LinkStatus.Failed),
);

export type LinkStatusValue = Infer<typeof linkStatusValidator>;

export const LINK_QUEUE_LIMITS = {
  urlLength: 2000,
  noteLength: 2000,
  errorLength: 1000,
  openItems: 200,
  factIds: 200,
  listItems: 50,
  toolListItems: 10,
  factsShown: 5,
  staleHours: 24,
  resetBatchSize: 100,
} as const;

export const LINK_STALE_MS = LINK_QUEUE_LIMITS.staleHours * 60 * 60 * 1000;

export const LinkQueueError = {
  NotFound: "Link queue item not found",
  UrlTooLong: `A link has at most ${LINK_QUEUE_LIMITS.urlLength} characters`,
  NoteTooLong: `A note has at most ${LINK_QUEUE_LIMITS.noteLength} characters`,
  ErrorTooLong: `An error text has at most ${LINK_QUEUE_LIMITS.errorLength} characters`,
  ErrorRequired: "Write the cause of the failure",
  TooManyOpen: `The Link queue has ${LINK_QUEUE_LIMITS.openItems} open links. Wait for the agent or remove a link`,
  TooManyFacts: `A link has at most ${LINK_QUEUE_LIMITS.factIds} Facts`,
  NotQueued: "Only a queued link can start",
  NotInProgress: "Only a link in progress can finish",
  NotFailed: "Only a failed link can try again",
  NotRemovable: "A link in progress cannot be removed",
} as const;

export type ParsedLink = { url: string; cleanUrl: string; kind: LinkKind };

export function parseLink(input: string): ParsedLink | null {
  const url = input.trim();
  if (url.length > LINK_QUEUE_LIMITS.urlLength) throw new Error(LinkQueueError.UrlTooLong);
  const youtube = parseYoutubeLink(url);
  const clean = youtube ? youtubeWatchUrl(youtube.videoId) : cleanUrl(url);
  if (clean === null) return null;
  return { url, cleanUrl: clean, kind: youtube ? LinkKind.YouTube : LinkKind.Website };
}

export function parseNote(input: string | undefined): string | undefined {
  const note = input?.trim();
  if (!note) return undefined;
  if (note.length > LINK_QUEUE_LIMITS.noteLength) throw new Error(LinkQueueError.NoteTooLong);
  return note;
}

export function parseFailure(input: string): string {
  const error = input.trim();
  if (!error) throw new Error(LinkQueueError.ErrorRequired);
  if (error.length > LINK_QUEUE_LIMITS.errorLength) throw new Error(LinkQueueError.ErrorTooLong);
  return error;
}

export function isOpen(status: LinkStatusValue): boolean {
  return status === LinkStatus.Queued || status === LinkStatus.InProgress;
}

export function canRemove(status: LinkStatusValue): boolean {
  return status !== LinkStatus.InProgress;
}
