import { scrubText } from "@/lib/analytics/scrub";

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const CODE_DIGITS = 6;
const PATH_LIMIT = 100;
const ID_SEGMENT = /^[\w-]{16,}$/;

export function errorReference(error: unknown): string {
  const text = error instanceof Error ? `${error.name}:${scrubText(error.message)}` : "unknown";
  let hash = FNV_OFFSET;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), FNV_PRIME) >>> 0;
  }
  return `E-${hash.toString(16).padStart(8, "0").slice(0, CODE_DIGITS).toUpperCase()}`;
}

export function safePath(pathname: string): string {
  return pathname
    .split("/")
    .map((segment) => (ID_SEGMENT.test(segment) ? ":id" : segment))
    .join("/")
    .slice(0, PATH_LIMIT);
}

export type ClientErrorReport = { reference: string; name: string; message: string; path: string };

export function clientErrorReport(error: unknown, pathname: string): ClientErrorReport {
  return {
    reference: errorReference(error),
    name: error instanceof Error ? error.name.slice(0, 60) : "NonError",
    message: error instanceof Error ? scrubText(error.message).slice(0, 200) : "",
    path: safePath(pathname),
  };
}
