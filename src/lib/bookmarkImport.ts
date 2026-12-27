import { Parser } from "htmlparser2";
import {
  BOOKMARK_LIMITS,
  cutFolder,
  cutTitle,
  parseBookmarkLink,
  type ImportCounts,
} from "../../convex/bookmarks/rules";
import { inBatches } from "./factFile";

export const IMPORT_LIMITS = { fileBytes: 5 * 1024 * 1024, links: 5000 } as const;

export const ImportMessage = {
  FileTooLarge: "The file is larger than 5 MB. Nothing was imported.",
  TooManyLinks: `The file has more than ${IMPORT_LIMITS.links.toLocaleString("en-US")} links. Nothing was imported.`,
  NoLinks: "The file has no bookmarks. Select the HTML bookmark export of a browser.",
} as const;

export type ImportItem = { url: string; title: string; folder: string[] };

export type ParsedBookmarkFile = { ok: true; items: ImportItem[] } | { ok: false; error: string };

const REFUSED_BY_SERVER: ImportItem = { url: "", title: "", folder: [] };

function isAllowedLink(url: string): boolean {
  try {
    parseBookmarkLink(url);
    return true;
  } catch {
    return false;
  }
}

function toItem(url: string, title: string, folders: readonly string[]): ImportItem {
  if (!isAllowedLink(url)) return REFUSED_BY_SERVER;
  return { url, title: cutTitle(title), folder: cutFolder(folders) };
}

type OpenText = { tag: "a" | "h3"; href: string | undefined; text: string };

function createCollector() {
  const items: ImportItem[] = [];
  const levels: (string | null)[] = [];
  let folderName: string | null = null;
  let open: OpenText | null = null;
  let ignored = 0;
  const isIgnored = (name: string) => name === "script" || name === "style";

  return {
    items,
    onopentag(name: string, attributes: Record<string, string>) {
      if (isIgnored(name)) ignored += 1;
      if (name === "dl") {
        levels.push(folderName);
        folderName = null;
      }
      if (name === "a" || name === "h3") open = { tag: name, href: attributes["href"], text: "" };
    },
    ontext(text: string) {
      if (open && ignored === 0) open.text += text;
    },
    onclosetag(name: string) {
      if (isIgnored(name)) ignored -= 1;
      if (name === "dl") levels.pop();
      if (open?.tag !== name) return;
      if (open.tag === "h3") folderName = open.text;
      else {
        folderName = null;
        if (open.href !== undefined && items.length <= IMPORT_LIMITS.links) {
          const folders = levels.filter((level) => level !== null);
          items.push(toItem(open.href, open.text, folders));
        }
      }
      open = null;
    },
  };
}

export function parseBookmarkFile(html: string): ParsedBookmarkFile {
  const { items, ...handlers } = createCollector();
  const parser = new Parser(handlers);
  parser.write(html);
  parser.end();
  if (items.length > IMPORT_LIMITS.links) return { ok: false, error: ImportMessage.TooManyLinks };
  if (items.length === 0) return { ok: false, error: ImportMessage.NoLinks };
  return { ok: true, items };
}

export async function readBookmarkFile(file: Pick<File, "size" | "text">): Promise<ParsedBookmarkFile> {
  if (file.size > IMPORT_LIMITS.fileBytes) return { ok: false, error: ImportMessage.FileTooLarge };
  return parseBookmarkFile(await file.text());
}

export type ImportProgress = { sent: number; counts: ImportCounts };

export type ImportOutcome = ImportProgress & { failure: unknown };

type BatchSender<Id> = (args: {
  importId?: Id;
  items: ImportItem[];
}) => Promise<{ importId: Id; counts: ImportCounts }>;

export async function importInBatches<Id>(
  items: readonly ImportItem[],
  send: BatchSender<Id>,
  onProgress?: (progress: ImportProgress) => void,
): Promise<ImportOutcome> {
  let importId: Id | undefined;
  let done: ImportProgress = { sent: 0, counts: { added: 0, duplicate: 0, archived: 0, refused: 0 } };
  for (const batch of inBatches(items, BOOKMARK_LIMITS.importBatch)) {
    try {
      const result = await send(importId === undefined ? { items: batch } : { importId, items: batch });
      importId = result.importId;
      done = { sent: done.sent + batch.length, counts: result.counts };
      onProgress?.(done);
    } catch (failure) {
      return { ...done, failure };
    }
  }
  return { ...done, failure: null };
}
