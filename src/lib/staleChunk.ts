const STALE_CHUNK_MESSAGES = [
  "Failed to fetch dynamically imported module",
  "error loading dynamically imported module",
  "Importing a module script failed",
  "Unable to preload CSS",
] as const;

const RELOADED_KEY = "stale-chunk-reloaded";

type ReloadDeps = {
  storage: Pick<Storage, "getItem" | "setItem">;
  reload: () => void;
};

export function isStaleChunkError(error: unknown): error is Error {
  return error instanceof Error && STALE_CHUNK_MESSAGES.some((message) => error.message.includes(message));
}

export function reloadOnceForStaleChunk(error: unknown, { storage, reload }: ReloadDeps): boolean {
  if (!isStaleChunkError(error)) return false;
  try {
    if (storage.getItem(RELOADED_KEY) === error.message) return false;
    storage.setItem(RELOADED_KEY, error.message);
  } catch {
    return false;
  }
  reload();
  return true;
}
