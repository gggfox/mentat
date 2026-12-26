import { ConvexError, v, type Infer } from "convex/values";
import { cleanUrl } from "../library/cleanUrl";
import { archivedByValidator, DAY_MS } from "../review/archive";

export const BOOKMARK_LIMITS = {
  urlLength: 2048,
  titleLength: 500,
  folderDepth: 10,
  folderNameLength: 100,
  tags: 5,
  perUser: 10_000,
  idsPerCall: 100,
  importBatch: 100,
  importWindowMs: 60 * 60 * 1000,
  archiveDays: 30,
  historyDays: 365,
  historyPerUser: 50_000,
  pageSize: 100,
  searchResults: 50,
  scannedRows: 1024,
  searchTerms: 16,
  folderScanRows: 10_000,
  folderScanBytes: 8 * 1024 * 1024,
  cleanupBatchSize: 200,
  cleanupBatchesPerRun: 100,
} as const;

export const BookmarkAction = {
  Add: "add",
  Edit: "edit",
  Move: "move",
  Delete: "delete",
  Restore: "restore",
  Import: "import",
} as const;

export const bookmarkActionValidator = v.union(
  v.literal(BookmarkAction.Add),
  v.literal(BookmarkAction.Edit),
  v.literal(BookmarkAction.Move),
  v.literal(BookmarkAction.Delete),
  v.literal(BookmarkAction.Restore),
  v.literal(BookmarkAction.Import),
);

export const bookmarkActorValidator = v.union(v.object({ kind: v.literal("owner") }), ...archivedByValidator.members);

export type BookmarkActor = Infer<typeof bookmarkActorValidator>;

export const OWNER_ACTOR: BookmarkActor = { kind: "owner" };

export const importCountsValidator = v.object({
  added: v.number(),
  duplicate: v.number(),
  archived: v.number(),
  refused: v.number(),
});

export type ImportCounts = Infer<typeof importCountsValidator>;

export const BookmarkError = {
  NotFound: "Bookmark not found",
  InvalidLink: "Enter a web link that starts with http or https",
  LinkTooLong: `A link has at most ${BOOKMARK_LIMITS.urlLength} characters`,
  TitleTooLong: `A title has at most ${BOOKMARK_LIMITS.titleLength} characters`,
  FolderTooDeep: `A folder has at most ${BOOKMARK_LIMITS.folderDepth} levels`,
  FolderNameRequired: "A folder name cannot be empty",
  FolderNameTooLong: `A folder name has at most ${BOOKMARK_LIMITS.folderNameLength} characters`,
  TooManyBookmarks: `You can have at most ${BOOKMARK_LIMITS.perUser} Bookmarks, with the Archive`,
  NoIds: "Select at least one Bookmark",
  TooManyIds: `Select at most ${BOOKMARK_LIMITS.idsPerCall} Bookmarks`,
  LinkInUse: "A second Bookmark has this link",
  LinkInArchive: "A Bookmark in the Archive has this link. Restore it",
  Archived: "This Bookmark is in the Archive. Restore it first",
  NotArchived: "This Bookmark is not in the Archive",
  ImportTooLarge: `Send at most ${BOOKMARK_LIMITS.importBatch} links in one import batch`,
  ImportNotFound: "This import does not exist or is closed. Start the import again",
} as const;

export type ParsedLink = { url: string; urlKey: string };

export function parseBookmarkLink(link: string): ParsedLink {
  const trimmed = link.trim();
  if (trimmed.length > BOOKMARK_LIMITS.urlLength) throw new ConvexError(BookmarkError.LinkTooLong);
  const clean = cleanUrl(trimmed);
  if (!clean) throw new ConvexError(BookmarkError.InvalidLink);
  const url = new URL(trimmed);
  url.username = "";
  url.password = "";
  if (url.href.length > BOOKMARK_LIMITS.urlLength) throw new ConvexError(BookmarkError.LinkTooLong);
  return { url: url.href, urlKey: clean + url.hash };
}

function cleanText(text: string): string {
  return text
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cutText(text: string, length: number): string {
  return text
    .slice(0, length)
    .replace(/[\uD800-\uDBFF]$/, "")
    .trimEnd();
}

export function parseTitle(title: string | undefined, url: string): string {
  const cleaned = cleanText(title ?? "");
  if (cleaned.length > BOOKMARK_LIMITS.titleLength) throw new ConvexError(BookmarkError.TitleTooLong);
  return cleaned || cutText(url, BOOKMARK_LIMITS.titleLength);
}

export function cutTitle(title: string): string {
  return cutText(cleanText(title), BOOKMARK_LIMITS.titleLength);
}

export function parseFolder(folder: readonly string[]): string[] {
  if (folder.length > BOOKMARK_LIMITS.folderDepth) throw new ConvexError(BookmarkError.FolderTooDeep);
  const names = folder.map(cleanText);
  if (names.some((name) => !name)) throw new ConvexError(BookmarkError.FolderNameRequired);
  if (names.some((name) => name.length > BOOKMARK_LIMITS.folderNameLength)) {
    throw new ConvexError(BookmarkError.FolderNameTooLong);
  }
  return names;
}

export function cutFolder(folder: readonly string[]): string[] {
  return folder
    .map((name) => cutText(cleanText(name), BOOKMARK_LIMITS.folderNameLength))
    .filter((name) => name)
    .slice(0, BOOKMARK_LIMITS.folderDepth);
}

export function sameFolder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && isInFolder(a, b);
}

export function isInFolder(folder: readonly string[], parent: readonly string[]): boolean {
  return parent.every((name, level) => folder[level] === name);
}

export function afterSubfolders(folder: readonly string[]): string[] {
  return folder.map((name, level) => (level === folder.length - 1 ? `${name}\u0000` : name));
}

function words(text: string): string[] {
  return text.split(/[^\p{L}\p{N}]+/u).filter((word) => word);
}

export function searchTextOf(title: string, url: string): string {
  return words(`${title} ${url}`).join(" ");
}

export function searchTerms(text: string): string {
  return words(text).slice(0, BOOKMARK_LIMITS.searchTerms).join(" ");
}

export function bookmarkRemovalTime(archivedAt: number): number {
  return archivedAt + BOOKMARK_LIMITS.archiveDays * DAY_MS;
}
