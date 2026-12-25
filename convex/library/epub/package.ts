import { EPUB_LIMITS, EpubError } from "./limits";
import { assertSafePath, isForbiddenFile, resolveLink } from "./paths";
import {
  attr,
  childElements,
  elements,
  epubTypes,
  firstElement,
  type ParseXml,
  plainText,
  tagOf,
  type XmlNode,
} from "./xml";

export const CONTAINER_PATH = "META-INF/container.xml";
export const ENCRYPTION_PATH = "META-INF/encryption.xml";
const DRM_FILES = new Set(["META-INF/sinf.xml"]);

const FONT_OBFUSCATION = new Set(["http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC"]);
const TEXT_TYPES = new Set(["application/xhtml+xml", "text/html"]);

export type BookPackage = {
  title: string;
  authors: string[];
  spine: string[];
  navPath: string | undefined;
  ncxPath: string | undefined;
  coverPath: string | undefined;
  tocPagePaths: string[];
};

export type TocEntry = { title: string; level: number; path: string; fragment: string };

type ManifestItem = { id: string; path: string; mediaType: string; properties: string[] };

export function packagePath(containerXml: XmlNode): string {
  const rootFile = firstElement(containerXml, "rootfile");
  const path = rootFile ? attr(rootFile, "full-path") : "";
  if (!path) throw new Error(EpubError.Invalid);
  return assertSafePath(path);
}

export function hasDrm(paths: readonly string[], encryptionXml: XmlNode | undefined): boolean {
  if (paths.some((path) => DRM_FILES.has(path))) return true;
  if (!encryptionXml) return false;
  for (const data of elements(encryptionXml, "encrypteddata")) {
    const method = firstElement(data, "encryptionmethod");
    if (!method || !FONT_OBFUSCATION.has(attr(method, "Algorithm"))) return true;
  }
  return false;
}

export function parsePackage(opf: XmlNode, opfPath: string): BookPackage {
  const manifest = readManifest(opf, opfPath);
  const byId = new Map(manifest.map((item) => [item.id, item]));
  const spineNode = firstElement(opf, "spine");
  if (!spineNode) throw new Error(EpubError.Invalid);
  const spine = childElements(spineNode, "itemref")
    .map((ref) => byId.get(attr(ref, "idref")))
    .filter((item) => item !== undefined && TEXT_TYPES.has(item.mediaType))
    .flatMap((item) => (item ? [item.path] : []));
  const ncx =
    byId.get(attr(spineNode, "toc")) ?? manifest.find((item) => item.mediaType === "application/x-dtbncx+xml");
  const metaCover = [...elements(opf, "meta")].find((meta) => attr(meta, "name") === "cover");
  const cover =
    manifest.find((item) => item.properties.includes("cover-image")) ??
    (metaCover ? byId.get(attr(metaCover, "content")) : undefined);
  return {
    title: plainText(firstElement(opf, "title")).slice(0, EPUB_LIMITS.maxTitleLength),
    authors: [...elements(opf, "creator")].map(plainText).filter(Boolean).slice(0, 20),
    spine: [...new Set(spine)],
    navPath: manifest.find((item) => item.properties.includes("nav"))?.path,
    ncxPath: ncx?.path,
    coverPath: cover?.path,
    tocPagePaths: tocPages(opf, opfPath),
  };
}

function readManifest(opf: XmlNode, opfPath: string): ManifestItem[] {
  const node = firstElement(opf, "manifest");
  if (!node) throw new Error(EpubError.Invalid);
  return childElements(node, "item").flatMap((item) => {
    const link = resolveLink(opfPath, attr(item, "href"));
    if (!link || isForbiddenFile(link.path)) return [];
    return [
      {
        id: attr(item, "id"),
        path: link.path,
        mediaType: attr(item, "media-type").toLowerCase(),
        properties: attr(item, "properties").split(/\s+/),
      },
    ];
  });
}

function tocPages(opf: XmlNode, opfPath: string): string[] {
  return [...elements(opf, "reference")]
    .filter((reference) => attr(reference, "type").toLowerCase() === "toc")
    .flatMap((reference) => resolveLink(opfPath, attr(reference, "href"))?.path ?? []);
}

export function readToc(files: ReadonlyMap<string, string>, book: BookPackage, parseXml: ParseXml): TocEntry[] {
  const nav = book.navPath ? files.get(book.navPath) : undefined;
  const fromNav = nav && book.navPath ? navEntries(parseXml(nav), book.navPath) : [];
  if (fromNav.length > 0) return fromNav;
  const ncx = book.ncxPath ? files.get(book.ncxPath) : undefined;
  return ncx && book.ncxPath ? ncxEntries(parseXml(ncx), book.ncxPath) : [];
}

function navEntries(nav: XmlNode, navPath: string): TocEntry[] {
  const toc = [...elements(nav, "nav")].find((node) => epubTypes(node).includes("toc"));
  const list = toc ? firstElement(toc, "ol") : undefined;
  return list ? collectEntries(list, navPath, navItem) : [];
}

function ncxEntries(ncx: XmlNode, ncxPath: string): TocEntry[] {
  const map = firstElement(ncx, "navmap");
  return map ? collectEntries(map, ncxPath, ncxItem) : [];
}

type TocItem = { title: string; href: string; children: XmlNode | undefined };

function navItem(node: XmlNode): TocItem | undefined {
  if (tagOf(node) !== "li") return undefined;
  const label = childElements(node, "a", "span")[0];
  const link = label && tagOf(label) === "a" ? label : label && firstElement(label, "a");
  return { title: plainText(label), href: link ? attr(link, "href") : "", children: childElements(node, "ol")[0] };
}

function ncxItem(node: XmlNode): TocItem | undefined {
  if (tagOf(node) !== "navpoint") return undefined;
  const content = childElements(node, "content")[0];
  return {
    title: plainText(childElements(node, "navlabel")[0]),
    href: content ? attr(content, "src") : "",
    children: node,
  };
}

function collectEntries(root: XmlNode, fromPath: string, readItem: (node: XmlNode) => TocItem | undefined): TocEntry[] {
  const entries: TocEntry[] = [];
  const visit = (parent: XmlNode, level: number) => {
    if (level > EPUB_LIMITS.maxDepth) throw new Error(EpubError.Invalid);
    for (const item of Array.from(parent.childNodes, readItem)) {
      if (!item) continue;
      entries.push(...toEntry(item, level, fromPath));
      if (entries.length > EPUB_LIMITS.maxTocEntries) throw new Error(EpubError.Invalid);
      if (item.children) visit(item.children, level + 1);
    }
  };
  visit(root, 1);
  return entries;
}

function toEntry(item: TocItem, level: number, fromPath: string): TocEntry[] {
  const link = item.href ? resolveLink(fromPath, item.href) : firstLink(item.children, fromPath);
  return link && item.title ? [{ title: item.title.slice(0, EPUB_LIMITS.maxTitleLength), level, ...link }] : [];
}

function firstLink(node: XmlNode | undefined, fromPath: string) {
  const link = node ? firstElement(node, "a") : undefined;
  return link ? resolveLink(fromPath, attr(link, "href")) : null;
}
