import { SourceKind, sourceNeedsUrl, type Source } from "../../convex/review/source";

export type SourceDraft = { kind: SourceKind | ""; title: string; url: string; location: string };

export const EMPTY_SOURCE_DRAFT: SourceDraft = { kind: "", title: "", url: "", location: "" };

export const SOURCE_KIND_OPTIONS: readonly { value: SourceKind; label: string }[] = [
  { value: SourceKind.Book, label: "Book" },
  { value: SourceKind.Website, label: "Website" },
  { value: SourceKind.YouTube, label: "YouTube video" },
  { value: SourceKind.Other, label: "Other" },
];

const LOCATION_HINTS: Record<SourceKind, string> = {
  [SourceKind.Book]: "Chapter and section, like Ch. 6 Agents > Planning",
  [SourceKind.Website]: "Section of the page (optional)",
  [SourceKind.YouTube]: "Timestamp, like 12:30 (optional)",
  [SourceKind.Other]: "Location (optional)",
};

export function locationHint(kind: SourceKind): string {
  return LOCATION_HINTS[kind];
}

export function sourceKindLabel(kind: SourceKind): string {
  return SOURCE_KIND_OPTIONS.find((option) => option.value === kind)?.label ?? kind;
}

export function toSourceDraft(source: Source | undefined): SourceDraft {
  if (!source) return EMPTY_SOURCE_DRAFT;
  return { kind: source.kind, title: source.title, url: source.url ?? "", location: source.location ?? "" };
}

export function fromSourceDraft(draft: SourceDraft): Source | undefined {
  if (draft.kind === "") return undefined;
  const url = draft.url.trim();
  const location = draft.location.trim();
  return {
    kind: draft.kind,
    title: draft.title,
    ...(url ? { url } : {}),
    ...(location ? { location } : {}),
  };
}

export function isSourceDraftComplete(draft: SourceDraft): boolean {
  if (draft.kind === "") return true;
  if (!draft.title.trim()) return false;
  return !sourceNeedsUrl(draft.kind) || draft.url.trim().length > 0;
}

export function parseSourceKind(value: string): SourceKind | "" {
  return SOURCE_KIND_OPTIONS.find((option) => option.value === value)?.value ?? "";
}
