import { EPUB_LIMITS, EpubError } from "../../../convex/library/epub/limits";
import { CONTAINER_PATH } from "../../../convex/library/epub/package";
import { assertSafePath } from "../../../convex/library/epub/paths";

export type Bytes = Uint8Array<ArrayBuffer>;

export type EpubSource = {
  paths: readonly string[];
  read(path: string, maxBytes: number): Promise<Bytes>;
};

type ZipEntry = { method: number; compressedSize: number; headerOffset: number };

const END_SIGNATURE = 0x06054b50;
const ENTRY_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const END_LENGTH = 22;
const ENTRY_LENGTH = 46;
const LOCAL_LENGTH = 30;
const MAX_COMMENT_LENGTH = 65_535;
const STORED = 0;
const DEFLATED = 8;

export async function zipSource(file: Blob): Promise<EpubSource> {
  if (file.size > EPUB_LIMITS.maxArchiveBytes) throw new Error(EpubError.ArchiveTooLarge);
  const entries = readDirectory(await directoryView(file));
  return atBookRoot({
    paths: [...entries.keys()],
    read: async (path, maxBytes) => {
      const entry = entries.get(path);
      if (!entry) throw new Error(EpubError.Invalid);
      return await readEntry(file, entry, maxBytes);
    },
  });
}

function atBookRoot(source: EpubSource): EpubSource {
  const [container] = source.paths
    .filter((path) => path === CONTAINER_PATH || path.endsWith(`/${CONTAINER_PATH}`))
    .sort((a, b) => a.length - b.length);
  const root = container?.slice(0, -CONTAINER_PATH.length);
  if (!root) return source;
  return {
    paths: source.paths.filter((path) => path.startsWith(root)).map((path) => path.slice(root.length)),
    read: async (path, maxBytes) => await source.read(root + path, maxBytes),
  };
}

export function folderSource(files: readonly { path: string; file: Blob }[]): EpubSource {
  if (files.length > EPUB_LIMITS.maxEntries) throw new Error(EpubError.TooManyFiles);
  const byPath = new Map(files.map(({ path, file }) => [assertSafePath(path), file]));
  return atBookRoot({
    paths: [...byPath.keys()],
    read: async (path, maxBytes) => {
      const file = byPath.get(path);
      if (!file) throw new Error(EpubError.Invalid);
      if (file.size > maxBytes) throw new Error(EpubError.TooLarge);
      return new Uint8Array(await file.arrayBuffer());
    },
  });
}

async function viewOf(blob: Blob): Promise<DataView<ArrayBuffer>> {
  return new DataView(await blob.arrayBuffer());
}

async function directoryView(file: Blob): Promise<{ view: DataView<ArrayBuffer>; count: number }> {
  const tail = await viewOf(file.slice(Math.max(0, file.size - END_LENGTH - MAX_COMMENT_LENGTH)));
  let end = tail.byteLength - END_LENGTH;
  while (end >= 0 && tail.getUint32(end, true) !== END_SIGNATURE) end--;
  if (end < 0) throw new Error(EpubError.Invalid);
  const count = tail.getUint16(end + 10, true);
  const size = tail.getUint32(end + 12, true);
  const offset = tail.getUint32(end + 16, true);
  if (count > EPUB_LIMITS.maxEntries || size > EPUB_LIMITS.maxDirectoryBytes) throw new Error(EpubError.TooManyFiles);
  if (offset + size > file.size) throw new Error(EpubError.Invalid);
  return { view: await viewOf(file.slice(offset, offset + size)), count };
}

function readDirectory({ view, count }: { view: DataView<ArrayBuffer>; count: number }): Map<string, ZipEntry> {
  const entries = new Map<string, ZipEntry>();
  let at = 0;
  for (let index = 0; index < count; index++) {
    if (at + ENTRY_LENGTH > view.byteLength || view.getUint32(at, true) !== ENTRY_SIGNATURE) {
      throw new Error(EpubError.Invalid);
    }
    const nameLength = view.getUint16(at + 28, true);
    const next = at + ENTRY_LENGTH + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (next > view.byteLength) throw new Error(EpubError.Invalid);
    const path = new TextDecoder().decode(new Uint8Array(view.buffer, at + ENTRY_LENGTH, nameLength));
    assertSafePath(path);
    if (entries.has(path)) throw new Error(EpubError.Invalid);
    if (!path.endsWith("/")) {
      if ((view.getUint16(at + 8, true) & 1) === 1) throw new Error(EpubError.Drm);
      entries.set(path, {
        method: view.getUint16(at + 10, true),
        compressedSize: view.getUint32(at + 20, true),
        headerOffset: view.getUint32(at + 42, true),
      });
    }
    at = next;
  }
  return entries;
}

async function readEntry(file: Blob, entry: ZipEntry, maxBytes: number): Promise<Bytes> {
  const header = await viewOf(file.slice(entry.headerOffset, entry.headerOffset + LOCAL_LENGTH));
  if (header.byteLength < LOCAL_LENGTH || header.getUint32(0, true) !== LOCAL_SIGNATURE) {
    throw new Error(EpubError.Invalid);
  }
  const start = entry.headerOffset + LOCAL_LENGTH + header.getUint16(26, true) + header.getUint16(28, true);
  const data = file.slice(start, start + entry.compressedSize);
  if (data.size !== entry.compressedSize) throw new Error(EpubError.Invalid);
  if (entry.method === STORED) return await collect(data.stream(), maxBytes);
  if (entry.method !== DEFLATED) throw new Error(EpubError.Invalid);
  return await collect(data.stream().pipeThrough(new DecompressionStream("deflate-raw")), maxBytes);
}

async function collect(stream: ReadableStream<Uint8Array>, maxBytes: number): Promise<Bytes> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read().catch(() => {
      throw new Error(EpubError.Invalid);
    });
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error(EpubError.TooLarge);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return bytes;
}
