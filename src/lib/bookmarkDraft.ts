import { cutTitle, parseBookmarkLink } from "../../convex/bookmarks/rules";
import { bookmarkError } from "@/lib/bookmarks";

export const ADD_PATH = "/bookmarks/add";

const STORAGE_KEY = "bookmark-draft";
const WINDOW_FEATURES = "popup,noopener,noreferrer,width=480,height=720";

export type BookmarkDraft = { url: string; title: string; problem: string | null };

export function barButtonCode(origin: string): string {
  const page = JSON.stringify(`${origin}${ADD_PATH}#`);
  const features = JSON.stringify(WINDOW_FEATURES);
  return `javascript:(()=>{window.open(${page}+new URLSearchParams({url:location.href,title:document.title}),"_blank",${features})})()`;
}

export function parseDraft(fragment: string): BookmarkDraft {
  const fields = new URLSearchParams(fragment);
  const link = fields.get("url") ?? "";
  const title = cutTitle(fields.get("title") ?? "");
  if (!link) return { url: "", title, problem: null };
  try {
    return { url: parseBookmarkLink(link).url, title, problem: null };
  } catch (error) {
    return { url: "", title, problem: bookmarkError(error) };
  }
}

export function keepDraft(fragment: string): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, fragment);
  } catch {
    return;
  }
}

export function keptDraft(): string {
  try {
    return sessionStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function dropDraft(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    return;
  }
}
