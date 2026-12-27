import { ConvexError } from "convex/values";
import type { AddResult } from "../../convex/bookmarks/mutations";
import { type BookmarkAction, sameFolder, type BookmarkActor, type ImportCounts } from "../../convex/bookmarks/rules";
import { toDate } from "../../convex/lib/time";
import { parseTagNames } from "../../convex/library/tag";
import { errorMessage } from "@/components/library/format";

export const NO_FOLDER = "No folder";

export type FolderCount = { folder: string[]; count: number };

export type FolderPage = { folders: FolderCount[]; isDone: boolean; continueCursor: string };

export type FolderNode = { key: string; folder: string[]; name: string; depth: number; count: number };

export function folderKey(folder: readonly string[]): string {
  return JSON.stringify(folder);
}

export function folderLabel(folder: readonly string[]): string {
  return folder.length === 0 ? NO_FOLDER : folder.join(" / ");
}

type AddOutcome = Pick<AddResult, "status"> & { bookmark: Pick<AddResult["bookmark"], "folder" | "title"> };

const ADD_RESULTS = {
  added: "Added to",
  duplicate: "This link is already a Bookmark in",
  restored: "Restored from the Archive into",
} as const;

export function addSummary({ status, bookmark }: AddOutcome): string {
  return `${ADD_RESULTS[status]} ${folderLabel(bookmark.folder)}: ${bookmark.title}`;
}

export function nextFolderCursors(pages: readonly (FolderPage | undefined)[]): string[] {
  const cursors: string[] = [];
  for (const page of pages) {
    if (!page || page.isDone) break;
    cursors.push(page.continueCursor);
  }
  return cursors;
}

function compareFolders(a: readonly string[], b: readonly string[]): number {
  const level = a.findIndex((name, index) => name !== b[index]);
  if (level < 0) return a.length - b.length;
  const other = b[level];
  const name = a[level];
  if (other === undefined || name === undefined) return 1;
  return name.localeCompare(other) || (name < other ? -1 : 1);
}

export function folderTree(rows: readonly FolderCount[]): FolderNode[] {
  const nodes = new Map<string, FolderNode>();
  for (const { folder, count } of rows) {
    for (let depth = 1; depth <= folder.length; depth += 1) {
      const path = folder.slice(0, depth);
      const key = folderKey(path);
      const node = nodes.get(key) ?? { key, folder: path, name: path[depth - 1] ?? "", depth, count: 0 };
      node.count += count;
      nodes.set(key, node);
    }
  }
  return [...nodes.values()].sort((a, b) => compareFolders(a.folder, b.folder));
}

export function looseCount(rows: readonly FolderCount[]): number {
  return rows.filter((row) => sameFolder(row.folder, [])).reduce((total, row) => total + row.count, 0);
}

export function isAgent(actor: BookmarkActor): boolean {
  return actor.kind !== "owner";
}

export function actorLabel(actor: BookmarkActor): string {
  if (actor.kind === "accessToken") return `Access token: ${actor.name}`;
  if (actor.kind === "oauthGrant") return `Connected client: ${actor.clientName}`;
  return "You";
}

type Action = (typeof BookmarkAction)[keyof typeof BookmarkAction];

export const ACTION_LABELS: Record<Action, string> = {
  add: "Added",
  edit: "Edited",
  move: "Moved",
  delete: "Deleted",
  restore: "Restored",
  import: "Imported",
};

export function folderChange(before: readonly string[] | null, after: readonly string[] | null): string | null {
  if (before && after) {
    return sameFolder(before, after)
      ? `In ${folderLabel(after)}`
      : `From ${folderLabel(before)} to ${folderLabel(after)}`;
  }
  if (before) return `From ${folderLabel(before)}`;
  return after ? `In ${folderLabel(after)}` : null;
}

export function importSummary(counts: ImportCounts): string {
  return `${counts.added} added, ${counts.duplicate} already there, ${counts.archived} in the Archive, ${counts.refused} refused`;
}

export function dateTime(timestamp: number): string {
  return toDate(timestamp).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function tagsFromText(text: string): string[] {
  const names = text.split(",").filter((name) => name.trim());
  return names.length === 0 ? [] : parseTagNames(names);
}

export function bookmarkError(error: unknown): string {
  if (error instanceof ConvexError && typeof error.data === "string") return error.data;
  return errorMessage(error);
}
