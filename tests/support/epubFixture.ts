import { deflateRawSync } from "node:zlib";
import { DOMParser } from "linkedom";
import type { ParseXml } from "../../convex/library/epub/xml";

export type FixtureFiles = Record<string, string | Uint8Array>;
type ZipOptions = { flags?: number; declaredSize?: number };

export const parseXml: ParseXml = (text) => new DOMParser().parseFromString(text, "text/xml");

export function zip(files: FixtureFiles, options: ZipOptions = {}): Blob {
  const locals: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [path, content] of Object.entries(files)) {
    const name = Buffer.from(path);
    const raw = Buffer.from(content);
    const data = deflateRawSync(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(options.flags ?? 0, 8);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(options.declaredSize ?? raw.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    directory.push(entry, name);
    offset += local.length + name.length + data.length;
  }
  const entries = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(directory.length / 2, 10);
  end.writeUInt32LE(entries.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Blob([Buffer.concat([...locals, entries, end])]);
}

export function png(width: number, height: number): Uint8Array {
  const bytes = Buffer.alloc(33);
  bytes.writeUInt32BE(0x89504e47, 0);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

export function page(body: string, attributes = ""): string {
  return `<?xml version="1.0"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Page</title></head><body ${attributes}>${body}</body></html>`;
}

type BookParts = {
  pages: Record<string, string>;
  nav?: string;
  ncx?: string;
  manifest?: string;
  extra?: FixtureFiles;
};

export function epub({ pages, nav, ncx, manifest = "", extra = {} }: BookParts): FixtureFiles {
  const names = Object.keys(pages);
  const items = names.map((name, i) => `<item id="p${i}" href="${name}" media-type="application/xhtml+xml"/>`);
  if (nav) items.push('<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>');
  if (ncx) items.push('<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>');
  const opf = `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Test Book</dc:title><dc:creator>Ada Writer</dc:creator></metadata><manifest>${items.join("")}${manifest}</manifest><spine toc="ncx">${names.map((_, i) => `<itemref idref="p${i}"/>`).join("")}</spine></package>`;
  return {
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<container><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    "OEBPS/content.opf": opf,
    ...Object.fromEntries(Object.entries(pages).map(([name, text]) => [`OEBPS/${name}`, text])),
    ...(nav ? { "OEBPS/nav.xhtml": page(`<nav epub:type="toc"><ol>${nav}</ol></nav>`) } : {}),
    ...(ncx ? { "OEBPS/toc.ncx": `<ncx><navMap>${ncx}</navMap></ncx>` } : {}),
    ...extra,
  };
}

export function navPoint(title: string, src: string, children = ""): string {
  return `<navPoint><navLabel><text>${title}</text></navLabel><content src="${src}"/>${children}</navPoint>`;
}

export function navLink(title: string, href: string, children = ""): string {
  return `<li><a href="${href}">${title}</a>${children ? `<ol>${children}</ol>` : ""}</li>`;
}
