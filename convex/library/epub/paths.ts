import { EPUB_LIMITS, EpubError } from "./limits";

export type BookLink = { path: string; fragment: string };

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const FORBIDDEN_FILE = /(^|\/)(itunes[^/]*|[^/]*\.(plist|css|js|mjs|otf|ttf|ttc|woff2?|eot))$/i;

export function assertSafePath(path: string): string {
  const unsafe =
    path.length === 0 ||
    path.length > EPUB_LIMITS.maxPathLength ||
    path.startsWith("/") ||
    path.includes("\\") ||
    path.includes("\0") ||
    SCHEME.test(path) ||
    path.split("/").includes("..");
  if (unsafe) throw new Error(EpubError.UnsafePath);
  return path;
}

export function isForbiddenFile(path: string): boolean {
  return FORBIDDEN_FILE.test(path);
}

export function resolveLink(fromPath: string, href: string): BookLink | null {
  const clean = href.trim();
  if (!clean || SCHEME.test(clean) || clean.startsWith("//")) return null;
  const [beforeHash = "", ...afterHash] = clean.split("#");
  const target = decode(beforeHash.split("?")[0] ?? "");
  const fragment = decode(afterHash.join("#"));
  if (target === null || fragment === null) return null;
  const path = target === "" ? fromPath : resolvePath(fromPath, target);
  return path ? { path, fragment } : null;
}

function resolvePath(fromPath: string, target: string): string | null {
  if (target.startsWith("/") || target.includes("\\") || target.includes("\0")) return null;
  const parts = fromPath.split("/").slice(0, -1);
  for (const part of target.split("/")) {
    if (part === "" || part === ".") continue;
    if (part !== "..") parts.push(part);
    else if (parts.pop() === undefined) return null;
  }
  return parts.join("/");
}

function decode(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}
