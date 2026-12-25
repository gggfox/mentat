import { EPUB_LIMITS, EpubError } from "../../../convex/library/epub/limits";
import {
  type BookPackage,
  CONTAINER_PATH,
  ENCRYPTION_PATH,
  hasDrm,
  packagePath,
  parsePackage,
} from "../../../convex/library/epub/package";
import { isForbiddenFile, resolveLink } from "../../../convex/library/epub/paths";
import type { TextPack } from "../../../convex/library/epub/textPack";
import { attr, cleanXml, elements, type ParseXml, pictureHref } from "../../../convex/library/epub/xml";
import { type PictureInfo, pictureInfo } from "./pictureInfo";
import type { Bytes, EpubSource } from "./source";

export type SourcePicture = PictureInfo & { path: string; blob: Blob };
export type UnpackedBook = {
  title: string;
  opfPath: string;
  files: TextPack["files"];
  pictures: SourcePicture[];
  skippedPictures: number;
};

const DECORATIVE = { maxIconSide: 64, minSide: 16, minUses: 5 };

export async function unpackBook(source: EpubSource, parseXml: ParseXml): Promise<UnpackedBook> {
  const reader = new BookSourceReader(source, parseXml);
  const encryption = source.paths.includes(ENCRYPTION_PATH) ? await reader.xml(ENCRYPTION_PATH) : undefined;
  if (hasDrm(source.paths, encryption)) throw new Error(EpubError.Drm);
  const opfPath = packagePath(await reader.xml(CONTAINER_PATH));
  const book = parsePackage(await reader.xml(opfPath), opfPath);
  const textPaths = new Set([...book.spine, book.navPath, book.ncxPath].filter((path) => path !== undefined));
  for (const path of textPaths) if (source.paths.includes(path)) await reader.text(path);
  const uses = pictureUses(book, reader.files, parseXml);
  const pictures: SourcePicture[] = [];
  for (const [path, count] of uses) {
    const picture = source.paths.includes(path) ? await reader.picture(path) : null;
    if (picture && !isDecorative(picture, count)) pictures.push(picture);
  }
  const files = [...reader.files]
    .filter(([path]) => path === opfPath || textPaths.has(path))
    .map(([path, text]) => ({ path, text }));
  return { title: book.title, opfPath, files, pictures, skippedPictures: uses.size - pictures.length };
}

class BookSourceReader {
  readonly files = new Map<string, string>();
  private textBytes = 0;
  private pictureBytes = 0;

  constructor(
    private readonly source: EpubSource,
    private readonly parseXml: ParseXml,
  ) {}

  async xml(path: string) {
    return this.parseXml(cleanXml(await this.text(path)));
  }

  async text(path: string): Promise<string> {
    const known = this.files.get(path);
    if (known !== undefined) return known;
    if (isForbiddenFile(path)) throw new Error(EpubError.Invalid);
    if (this.files.size >= EPUB_LIMITS.maxTextFiles) throw new Error(EpubError.TooManyFiles);
    const left = EPUB_LIMITS.maxTextBytes - this.textBytes;
    const bytes = await this.source.read(path, Math.min(EPUB_LIMITS.maxTextFileBytes, left));
    this.textBytes += bytes.byteLength;
    const text = decodeText(bytes);
    this.files.set(path, text);
    return text;
  }

  async picture(path: string): Promise<SourcePicture | null> {
    if (isForbiddenFile(path)) return null;
    const left = EPUB_LIMITS.maxSourcePicturesBytes - this.pictureBytes;
    const bytes = await this.source.read(path, Math.min(EPUB_LIMITS.maxSourcePictureBytes, left));
    this.pictureBytes += bytes.byteLength;
    const info = pictureInfo(bytes);
    if (!info || info.width * info.height > EPUB_LIMITS.maxPicturePixels) return null;
    return { ...info, path, blob: new Blob([bytes], { type: info.type }) };
  }
}

function decodeText(bytes: Bytes): string {
  const [first, second] = bytes;
  if (first === 0xff && second === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (first === 0xfe && second === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  return new TextDecoder().decode(bytes);
}

function pictureUses(
  book: BookPackage,
  files: ReadonlyMap<string, string>,
  parseXml: ParseXml,
): ReadonlyMap<string, number> {
  const uses = new Map<string, number>();
  for (const path of book.spine) {
    const text = files.get(path);
    if (!text) continue;
    for (const node of elements(parseXml(cleanXml(text)), "img", "image")) {
      const picture = resolveLink(path, pictureHref(node))?.path;
      if (!picture || picture === book.coverPath || attr(node, "role") === "presentation") continue;
      uses.set(picture, (uses.get(picture) ?? 0) + 1);
      if (uses.size > EPUB_LIMITS.maxPictures) throw new Error(EpubError.TooManyPictures);
    }
  }
  return uses;
}

function isDecorative({ width, height, type }: PictureInfo, uses: number): boolean {
  if (uses >= DECORATIVE.minUses) return true;
  if (type === "image/svg+xml") return false;
  return Math.max(width, height) <= DECORATIVE.maxIconSide || Math.min(width, height) < DECORATIVE.minSide;
}
