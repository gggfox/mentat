export const EDITOR_FILE_LIMITS = {
  maxBytesPerUser: 50 * 1024 * 1024,
  maxFilesPerUser: 5_000,
} as const;

export const EditorFileError = {
  Missing: "The uploaded file is missing.",
  NotImage: "The file is not an image.",
  LimitReached: `Your images use the ${EDITOR_FILE_LIMITS.maxBytesPerUser / (1024 * 1024)} MB limit. Delete images before you add more.`,
} as const;

const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/svg+xml",
]);

export function isEditorImage(contentType: string | undefined): boolean {
  return IMAGE_TYPES.has(contentType?.split(";")[0].trim().toLowerCase() ?? "");
}

export const MENTAT_FILE_SCHEME = "mentat-file:";
export const DIAGRAM_TITLE = "excalidraw";

export function mentatFileLink(storageId: string): string {
  return `${MENTAT_FILE_SCHEME}${storageId}`;
}

/** Gets the storage ID from a `mentat-file:` link, or null for another link. */
export function parseMentatFileLink(src: string): string | null {
  if (!src.startsWith(MENTAT_FILE_SCHEME)) return null;
  return src.slice(MENTAT_FILE_SCHEME.length) || null;
}
