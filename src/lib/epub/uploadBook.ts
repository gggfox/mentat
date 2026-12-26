import type { Id } from "../../../convex/_generated/dataModel";
import type { RegisterBookResult } from "../../../convex/documentsEpub";
import { EPUB_UPLOAD, EpubUploadError } from "../../../convex/library/epub/limits";
import type { PreparedBook } from "./prepareBook";
import type { ShrunkPicture } from "./shrinkPictures";

type DocumentId = Id<"documents">;
type FileId = Id<"_storage">;
type StoredPicture = { storageId: FileId; path: string; width: number; height: number };

export type BookApi = {
  generateUploadUrl(): Promise<string>;
  register(args: { storageId: FileId; fileName: string; pictureCount: number }): Promise<RegisterBookResult>;
  generatePictureUrls(args: { documentId: DocumentId; count: number }): Promise<string[]>;
  addPictures(args: { documentId: DocumentId; pictures: StoredPicture[] }): Promise<unknown>;
  finishUpload(args: { documentId: DocumentId }): Promise<unknown>;
  stopUpload(args: { documentId: DocumentId; cause: "stopped" | "failed" }): Promise<unknown>;
  send(url: string, body: Blob, signal?: AbortSignal): Promise<FileId>;
};

type UploadOptions = { onProgress?: (done: number, total: number) => void; signal?: AbortSignal };

const MAX_ATTEMPTS = 3;

export async function sendFile(url: string, body: Blob, signal?: AbortSignal): Promise<FileId> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": body.type },
    body,
    signal: signal ?? null,
  });
  if (!response.ok) throw new Error(EpubUploadError.Failed);
  const { storageId }: { storageId: FileId } = await response.json();
  return storageId;
}

export async function uploadBook(
  api: BookApi,
  book: PreparedBook,
  fileName: string,
  options: UploadOptions = {},
): Promise<RegisterBookResult> {
  const { signal } = options;
  const pack = new Blob([JSON.stringify(book.pack)], { type: EPUB_UPLOAD.packType });
  const storageId = await withRetry(async () => await api.send(await api.generateUploadUrl(), pack, signal), signal);
  const result = await api.register({ storageId, fileName, pictureCount: book.pictures.length });
  if (result.outcome !== "upload") return result;
  const { documentId } = result;
  try {
    const stored = new Set(result.storedPaths);
    const missing = book.pictures.filter((picture) => !stored.has(picture.path));
    let done = book.pictures.length - missing.length;
    options.onProgress?.(done, book.pictures.length);
    for (let start = 0; start < missing.length; start += EPUB_UPLOAD.picturesPerBatch) {
      const batch = missing.slice(start, start + EPUB_UPLOAD.picturesPerBatch);
      await withRetry(async () => await sendPictures(api, documentId, batch, signal), signal);
      done += batch.length;
      options.onProgress?.(done, book.pictures.length);
    }
    signal?.throwIfAborted();
    await api.finishUpload({ documentId });
    return result;
  } catch (error) {
    await api.stopUpload({ documentId, cause: signal?.aborted ? "stopped" : "failed" }).catch(() => undefined);
    throw error;
  }
}

async function sendPictures(
  api: BookApi,
  documentId: DocumentId,
  batch: readonly ShrunkPicture[],
  signal: AbortSignal | undefined,
): Promise<void> {
  const urls = await api.generatePictureUrls({ documentId, count: batch.length });
  const pictures = await Promise.all(
    batch.map(async ({ path, blob, width, height }, index): Promise<StoredPicture> => {
      const url = urls[index];
      if (!url) throw new Error(EpubUploadError.Failed);
      return { storageId: await api.send(url, blob, signal), path, width, height };
    }),
  );
  await api.addPictures({ documentId, pictures });
}

async function withRetry<T>(work: () => Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    signal?.throwIfAborted();
    try {
      return await work();
    } catch (error) {
      if (signal?.aborted || attempt >= MAX_ATTEMPTS) throw error;
    }
  }
}
