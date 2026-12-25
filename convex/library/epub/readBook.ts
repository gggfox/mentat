import { type Flow, headingLevel, isContainer, isSkippedBlock, renderChildren } from "./blocks";
import type { PictureRef } from "./inline";
import { EPUB_LIMITS, EpubError } from "./limits";
import { type BookPackage, parsePackage, readToc, type TocEntry } from "./package";
import { resolveLink } from "./paths";
import type { PackPicture, TextPack } from "./textPack";
import { attr, childrenOf, cleanXml, firstElement, type ParseXml, plainText, walkNodes, type XmlNode } from "./xml";

export type SectionLevel = 1 | 2 | 3;

export type BookFigure = { path: string; caption: string; width: number; height: number; order: number };

export type BookSection = {
  title: string;
  level: SectionLevel;
  parent: number | null;
  text: string;
  figures: BookFigure[];
};

export type Book = { title: string; authors: string[]; sections: BookSection[] };

type Draft = { title: string; level: SectionLevel; blocks: string[]; figures: BookFigure[]; skipped: boolean };
type BookFile = { path: string; body: XmlNode };
type Entry = { title: string; level: SectionLevel; path: string; fragment: string; skipped: boolean };
type Outline = { entries: Entry[]; headingLevels: Map<number, SectionLevel> };

const FRONT_MATTER = "Front matter";
const INDEX_TITLE = /^(index|subject index|índice|índice (alfabético|analítico))$/i;
const INDEX_POSITION_FROM_END = 3;

export function readBook(pack: TextPack, parseXml: ParseXml): Book {
  const parse: ParseXml = (text) => parseXml(cleanXml(text));
  const texts = new Map(pack.files.map((file) => [file.path, file.text]));
  const opf = texts.get(pack.opfPath);
  if (!opf) throw new Error(EpubError.Invalid);
  const book = parsePackage(parse(opf), pack.opfPath);
  const toc = readToc(texts, book, parse);
  const files = book.spine
    .filter((path) => !isTocPage(path, book, toc))
    .flatMap((path): BookFile[] => {
      const text = texts.get(path);
      const root = text ? parse(text) : undefined;
      const body = root ? firstElement(root, "body") : undefined;
      return body ? [{ path, body }] : [];
    });
  const sections = new BookWriter(outline(files, toc), pack.pictures).write(files);
  if (sections.length === 0) throw new Error(EpubError.NoText);
  return { title: book.title, authors: book.authors, sections };
}

function isTocPage(path: string, book: BookPackage, toc: readonly TocEntry[]): boolean {
  if (path === book.navPath) return true;
  return book.tocPagePaths.includes(path) && toc.filter((entry) => entry.path === path).length < 2;
}

function outline(files: readonly BookFile[], toc: readonly TocEntry[]): Outline {
  const inSpine = toc.filter((entry) => files.some((file) => file.path === entry.path));
  if (inSpine.length === 0) {
    const entries = files.map((file, index) => fileEntry(file, index));
    return { entries, headingLevels: headingLevels(files, entries) };
  }
  const chapters = inSpine.filter((entry) => entry.level === 1);
  const indexes = new Set(
    chapters.slice(-INDEX_POSITION_FROM_END).filter((entry) => INDEX_TITLE.test(entry.title.trim())),
  );
  let skipped = false;
  const entries = inSpine.flatMap((entry): Entry[] => {
    if (entry.level === 1) skipped = indexes.has(entry);
    const level = sectionLevel(entry.level);
    return level ? [{ ...entry, level, skipped }] : [];
  });
  const isFlat = inSpine.every((entry) => entry.level === 1);
  return { entries, headingLevels: isFlat ? headingLevels(files, entries) : new Map() };
}

function sectionLevel(level: number): SectionLevel | null {
  return level === 1 || level === 2 || level === 3 ? level : null;
}

function fileEntry(file: BookFile, index: number): Entry {
  const title = sectionHeadings(file.body)
    .map(plainText)
    .find((text) => text !== "");
  return {
    title: (title ?? `Part ${index + 1}`).slice(0, EPUB_LIMITS.maxTitleLength),
    level: 1,
    path: file.path,
    fragment: "",
    skipped: false,
  };
}

function headingLevels(files: readonly BookFile[], entries: readonly Entry[]): Map<number, SectionLevel> {
  const found = new Set<number>();
  for (const file of files) {
    const startsChapter = entries.some((entry) => entry.path === file.path);
    const headings = sectionHeadings(file.body).slice(startsChapter ? 1 : 0);
    for (const heading of headings) found.add(headingLevel(heading));
  }
  const [second, third] = [...found].sort((a, b) => a - b);
  const levels = new Map<number, SectionLevel>();
  if (second !== undefined) levels.set(second, 2);
  if (third !== undefined) levels.set(third, 3);
  return levels;
}

function sectionHeadings(root: XmlNode): XmlNode[] {
  const headings: XmlNode[] = [];
  const stack = childrenOf(root).reverse();
  for (let node = stack.pop(); node; node = stack.pop()) {
    if (headingLevel(node) > 0) headings.push(node);
    else if (isContainer(node) && !isSkippedBlock(node)) stack.push(...childrenOf(node).reverse());
  }
  return headings;
}

class BookWriter {
  private readonly drafts: Draft[] = [];
  private readonly pictures: Map<string, PackPicture>;
  private figureCount = 0;
  private chars = 0;
  private anchors = new Map<string, Entry[]>();

  constructor(
    private readonly outline: Outline,
    pictures: readonly PackPicture[],
  ) {
    this.pictures = new Map(pictures.map((picture) => [picture.path, picture]));
  }

  write(files: readonly BookFile[]): BookSection[] {
    for (const file of files) this.writeFile(file);
    return finish(this.drafts);
  }

  private writeFile(file: BookFile): void {
    const ids = new Set([...walkNodes(file.body)].flatMap(idsOf));
    this.anchors = new Map();
    for (const entry of this.outline.entries.filter((item) => item.path === file.path)) {
      if (entry.fragment && ids.has(entry.fragment)) {
        this.anchors.set(entry.fragment, [...(this.anchors.get(entry.fragment) ?? []), entry]);
      } else if (!entry.fragment || entry.level === 1) {
        this.open(entry);
      }
    }
    const flow = this.flow(file.path);
    flow.anchor(file.body, false);
    renderChildren(file.body, flow);
  }

  private flow(filePath: string): Flow {
    return {
      pictures: [],
      keptPicture: (href) => {
        const path = resolveLink(filePath, href)?.path;
        return path !== undefined && this.pictures.has(path) ? path : null;
      },
      emit: (block) => this.emit(block),
      anchor: (node, deep) => this.reach(deep ? [...walkNodes(node)] : [node]),
      heading: (level, text) => this.heading(level, text),
      figure: (picture, caption) => this.figure(picture, caption),
    };
  }

  private reach(nodes: readonly XmlNode[]): void {
    if (this.anchors.size === 0) return;
    for (const id of nodes.flatMap(idsOf)) {
      const entries = this.anchors.get(id);
      if (!entries) continue;
      this.anchors.delete(id);
      for (const entry of entries) this.open(entry);
    }
  }

  private open(entry: Pick<Entry, "title" | "level" | "skipped">): void {
    if (this.drafts.length >= EPUB_LIMITS.maxSections) throw new Error(EpubError.TooLarge);
    this.drafts.push({ title: entry.title, level: entry.level, skipped: entry.skipped, blocks: [], figures: [] });
  }

  private current(): Draft {
    const last = this.drafts.at(-1);
    if (last) return last;
    const draft: Draft = { title: FRONT_MATTER, level: 1, skipped: false, blocks: [], figures: [] };
    this.drafts.push(draft);
    return draft;
  }

  private emit(block: string): void {
    if (!block) return;
    const draft = this.current();
    if (draft.skipped) return;
    this.chars += block.length;
    if (this.chars > EPUB_LIMITS.maxBookChars) throw new Error(EpubError.TooLarge);
    draft.blocks.push(block);
  }

  private heading(level: number, text: string): boolean {
    const draft = this.drafts.at(-1);
    if (draft?.skipped) return true;
    if (draft && draft.blocks.length === 0 && sameTitle(draft.title, text)) return true;
    const sectionLevel = this.outline.headingLevels.get(level);
    if (!draft || !sectionLevel) return false;
    this.open({ title: text.slice(0, EPUB_LIMITS.maxTitleLength), level: sectionLevel, skipped: false });
    return true;
  }

  private figure(ref: PictureRef, caption: string): string {
    const picture = this.pictures.get(ref.path);
    const draft = this.current();
    if (!picture || draft.skipped) return "";
    const text = (caption || ref.alt).replace(/\s+/g, " ").trim().slice(0, EPUB_LIMITS.maxCaptionLength);
    this.figureCount += 1;
    if (this.figureCount > EPUB_LIMITS.maxPictures) throw new Error(EpubError.TooManyPictures);
    draft.figures.push({ ...picture, caption: text, order: this.figureCount });
    const mark = `Figure ${this.figureCount}`;
    return text ? `[[${mark}: ${text.replace(/[[\]]/g, "")}]]` : `[[${mark}]]`;
  }
}

function idsOf(node: XmlNode): string[] {
  return [attr(node, "id"), attr(node, "name")].filter(Boolean);
}

function sameTitle(a: string, b: string): boolean {
  const [short = "", long = ""] = [a, b].map(titleKey).sort((x, y) => x.length - y.length);
  return short.length > 0 && (short === long || (short.length >= 3 && long.endsWith(short)));
}

function titleKey(title: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function finish(drafts: readonly Draft[]): BookSection[] {
  const kept: Draft[] = [];
  let nextLevel = 0;
  for (const draft of [...drafts].reverse()) {
    const isEmpty = draft.blocks.length === 0;
    if (draft.skipped || (isEmpty && nextLevel <= draft.level)) continue;
    kept.push(draft);
    nextLevel = draft.level;
  }
  const open: { level: number; index: number }[] = [];
  return kept.reverse().map((draft, index) => {
    while ((open.at(-1)?.level ?? 0) >= draft.level) open.pop();
    const parent = open.at(-1)?.index ?? null;
    open.push({ level: draft.level, index });
    const { title, level, figures, blocks } = draft;
    return { title, level, parent, text: blocks.join("\n\n"), figures };
  });
}
