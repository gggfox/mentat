import { v, type Infer } from "convex/values";

export const SourceKind = {
  Book: "book",
  Website: "website",
  YouTube: "youtube",
  Other: "other",
} as const;

export type SourceKind = (typeof SourceKind)[keyof typeof SourceKind];

export const sourceKindValidator = v.union(
  v.literal(SourceKind.Book),
  v.literal(SourceKind.Website),
  v.literal(SourceKind.YouTube),
  v.literal(SourceKind.Other),
);

export const sourceValidator = v.object({
  kind: sourceKindValidator,
  title: v.string(),
  url: v.optional(v.string()),
  location: v.optional(v.string()),
});

export type Source = Infer<typeof sourceValidator>;

export const MAX_SOURCE_TITLE_LENGTH = 500;
export const MAX_SOURCE_LOCATION_LENGTH = 200;
export const MAX_SOURCE_URL_LENGTH = 2000;

const KINDS_WITH_URL: readonly SourceKind[] = [SourceKind.Website, SourceKind.YouTube];

export const SourceError = {
  Required: "A Fact needs a source or a sectionId",
  SourceAndSection: "Give a source or a sectionId, not both",
  SectionNotInBook: "sectionId works only for a book: an EPUB or a PDF. Give a source instead",
  EmptyTitle: "A Source needs a title",
  TitleTooLong: `A Source title has at most ${MAX_SOURCE_TITLE_LENGTH} characters`,
  LocationTooLong: `A Source location has at most ${MAX_SOURCE_LOCATION_LENGTH} characters`,
  UrlRequired: "A website or YouTube Source needs a link",
  InvalidUrl: `A Source link must start with http or https and have at most ${MAX_SOURCE_URL_LENGTH} characters`,
} as const;

export function sourceNeedsUrl(kind: SourceKind): boolean {
  return KINDS_WITH_URL.includes(kind);
}

function isWebUrl(text: string): boolean {
  if (text.length > MAX_SOURCE_URL_LENGTH) return false;
  try {
    const { protocol } = new URL(text);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

type SourceInput = { kind: SourceKind; title: string; url?: string | undefined; location?: string | undefined };

export function toSource({ kind, title, url, location }: SourceInput): Source {
  return { kind, title, ...(url === undefined ? {} : { url }), ...(location === undefined ? {} : { location }) };
}

export function parseSource(input: SourceInput): Source {
  const title = input.title.trim();
  const url = input.url?.trim() || undefined;
  const location = input.location?.trim() || undefined;
  if (!title) throw new Error(SourceError.EmptyTitle);
  if (title.length > MAX_SOURCE_TITLE_LENGTH) throw new Error(SourceError.TitleTooLong);
  if (location && location.length > MAX_SOURCE_LOCATION_LENGTH) throw new Error(SourceError.LocationTooLong);
  if (url === undefined && sourceNeedsUrl(input.kind)) throw new Error(SourceError.UrlRequired);
  if (url !== undefined && !isWebUrl(url)) throw new Error(SourceError.InvalidUrl);
  return toSource({ kind: input.kind, title, url, location });
}

export function sameSource(a: Source | undefined, b: Source | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return a.kind === b.kind && a.title === b.title && a.url === b.url && a.location === b.location;
}
