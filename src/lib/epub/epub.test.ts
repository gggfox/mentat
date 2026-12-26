import { describe, expect, it } from "vitest";
import { EPUB_LIMITS, EpubError } from "../../../convex/library/epub/limits";
import { readBook } from "../../../convex/library/epub/readBook";
import { parseTextPack } from "../../../convex/library/epub/textPack";
import {
  epub,
  type FixtureFiles,
  navLink,
  navPoint,
  page,
  parseXml,
  png,
  zip,
} from "../../../tests/support/epubFixture";
import { textPack } from "./prepareBook";
import { shrinkPictures } from "./shrinkPictures";
import { folderSource, zipSource } from "./source";
import { unpackBook } from "./unpackBook";

async function read(files: FixtureFiles) {
  const unpacked = await unpackBook(await zipSource(zip(files)), parseXml);
  const pictures = await shrinkPictures(unpacked.pictures, { encode: async () => null });
  const pack = parseTextPack(JSON.stringify(textPack(unpacked, pictures)));
  return { unpacked, pack, book: readBook(pack, parseXml) };
}

const outline = (book: Awaited<ReturnType<typeof read>>["book"]) =>
  book.sections.map((section) => [section.level, section.title, section.parent]);

const chapterPage = page(
  `<section id="c1"><h1>Chapter 1. Agents</h1><p>Intro&nbsp;text.</p>
   <section id="s1"><h1>Planning</h1><p>Plan text.</p>
   <section id="d1"><h2>Overview</h2><p>Deep text.</p>
   <section id="e1"><h3>Fourth</h3><p>Fourth text.</p></section></section></section></section>`,
);

describe("section tree", () => {
  it("reads chapters, sections and subsections from an EPUB 3 book", async () => {
    const nav = navLink(
      "1. Agents",
      "ch1.xhtml#c1",
      navLink("Planning", "ch1.xhtml#s1", navLink("Overview", "ch1.xhtml#d1", navLink("Fourth", "ch1.xhtml#e1"))),
    );
    const { book } = await read(epub({ pages: { "ch1.xhtml": chapterPage }, nav }));
    expect(book).toMatchObject({ title: "Test Book", authors: ["Ada Writer"] });
    expect(outline(book)).toEqual([
      [1, "1. Agents", null],
      [2, "Planning", 0],
      [3, "Overview", 1],
    ]);
    expect(book.sections.map((section) => section.text)).toEqual([
      "Intro text.",
      "Plan text.",
      "Deep text.\n\n#### Fourth\n\nFourth text.",
    ]);
  });

  it("reads an EPUB 2 book and leaves out its index and its contents page", async () => {
    const pages = {
      "toc.xhtml": page('<nav epub:type="toc"><ol><li>Agents 1</li></ol></nav>'),
      "ch1.xhtml": chapterPage,
      "ix.xhtml": page('<h1 id="ix">Index</h1><p>agent, 12</p><h2 id="ixa">A</h2><p>actor, 3</p>'),
    };
    const ncx =
      navPoint("Agents", "ch1.xhtml", navPoint("Planning", "ch1.xhtml#s1")) +
      navPoint("Index", "ix.xhtml#ix", navPoint("A", "ix.xhtml#ixa"));
    const { book } = await read(epub({ pages, ncx }));
    expect(outline(book)).toEqual([
      [1, "Agents", null],
      [2, "Planning", 0],
    ]);
    expect(book.sections.map((section) => section.text).join()).not.toMatch(/actor|agent, 12/);
  });

  it("uses the headings when the table of contents is flat", async () => {
    const body = "<h1>Chapter 1</h1><p>a</p><h2>One</h2><p>b</p><h3>Two</h3><p>c</p><h4>Three</h4><p>d</p>";
    const ncx = navPoint("Chapter 1", "a.xhtml") + navPoint("Chapter 2", "b.xhtml");
    const pages = { "a.xhtml": page(body), "b.xhtml": page("<h1>Chapter 2</h1><p>e</p>") };
    const { book } = await read(epub({ pages, ncx }));
    expect(outline(book)).toEqual([
      [1, "Chapter 1", null],
      [2, "One", 0],
      [3, "Two", 1],
      [1, "Chapter 2", null],
    ]);
    expect(book.sections[2]?.text).toBe("c\n\n#### Three\n\nd");
  });

  it("makes one chapter for each file with no table of contents", async () => {
    const pages = { "a.xhtml": page("<h1>First</h1><p>a</p>"), "b.xhtml": page("<p>b</p>") };
    const { book } = await read(epub({ pages }));
    expect(outline(book)).toEqual([
      [1, "First", null],
      [1, "Part 2", null],
    ]);
  });
});

describe("text", () => {
  const textOf = async (body: string, extra: FixtureFiles = {}) => {
    const { book } = await read(epub({ pages: { "a.xhtml": page(`<h1>T</h1>${body}`) }, extra }));
    return book.sections[0]?.text;
  };

  it("keeps code, lists and tables, and a # comment makes no Section", async () => {
    expect(await textOf("<pre># comment\n  x = 1</pre><p>end</p>")).toBe("```\n# comment\n  x = 1\n```\n\nend");
    expect(await textOf("<ol><li>a<ul><li>b</li></ul></li><li><p>c</p></li></ol>")).toBe("1. a\n   - b\n2. c");
    expect(await textOf("<table><tr><th>k</th><th>v</th></tr><tr><td>a|b</td></tr></table>")).toBe(
      "| k | v |\n| --- | --- |\n| a\\|b |  |",
    );
    expect(await textOf("<p>10<sup>6</sup> x<sub>i</sub> <code>f()</code></p>")).toBe("10^6 x_i `f()`");
  });

  it("removes scripts, styles and external pictures", async () => {
    const body =
      '<script>alert(1)</script><style>p{}</style><p onclick="x()">safe</p><img src="https://example.com/t.png"/>' +
      '<iframe src="https://example.com"/><p><a href="javascript:x()">link</a></p>';
    expect(await textOf(body)).toBe("safe\n\nlink");
  });

  it("does not expand the entities that a book declares", async () => {
    const bomb = `<!DOCTYPE html [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]><html><body><h1>T</h1><p>x&b;</p></body></html>`;
    const { book } = await read(epub({ pages: { "a.xhtml": bomb } }));
    expect(book.sections[0]?.text).not.toContain("aaaa");
  });
});

describe("figures", () => {
  it("keeps the caption, the place and the size, and skips decorative pictures", async () => {
    const body =
      '<h1>T</h1><p>before</p><figure><img src="img/a%20b.png" alt="alt"/><figcaption>Figure 1. Loop</figcaption></figure>' +
      '<div><img src="img/c.png"/></div><p>Figure 2: Next paragraph</p><p>after <img src="img/icon.png" alt="1"/></p>';
    const extra = {
      "OEBPS/img/a b.png": png(800, 600),
      "OEBPS/img/c.png": png(300, 200),
      "OEBPS/img/icon.png": png(12, 12),
      "OEBPS/img/unused.png": png(900, 900),
    };
    const { book, unpacked } = await read(epub({ pages: { "a.xhtml": page(body) }, extra }));
    expect(unpacked).toMatchObject({ skippedPictures: 1 });
    expect(unpacked.pictures.map((picture) => picture.path)).toEqual(["OEBPS/img/a b.png", "OEBPS/img/c.png"]);
    expect(book.sections[0]?.text).toBe(
      "before\n\n[[Figure 1: Figure 1. Loop]]\n\n[[Figure 2: Figure 2: Next paragraph]]\n\nafter (1)",
    );
    expect(book.sections[0]?.figures).toEqual([
      { path: "OEBPS/img/a b.png", caption: "Figure 1. Loop", width: 800, height: 600, order: 1 },
      { path: "OEBPS/img/c.png", caption: "Figure 2: Next paragraph", width: 300, height: 200, order: 2 },
    ]);
  });
});

describe("safety", () => {
  const simple = epub({ pages: { "a.xhtml": page("<h1>T</h1><p>a</p>") } });
  const open = async (files: FixtureFiles) => await unpackBook(await zipSource(zip(files)), parseXml);

  it("packs no Apple metadata, font, style or script, also when the book lists them", async () => {
    const manifest =
      '<item id="p0" href="a.xhtml" media-type="application/xhtml+xml"/>' +
      '<item id="m" href="../iTunesMetadata.plist" properties="nav" media-type="application/xhtml+xml"/>' +
      '<item id="ncx" href="font.otf" media-type="application/x-dtbncx+xml"/>';
    const files = {
      ...epub({ pages: { "a.xhtml": page("<h1>T</h1><p>a</p>") }, manifest }),
      "iTunesMetadata.plist": "SECRET",
      "iTunesMetadata-original.plist": "SECRET",
      "OEBPS/font.otf": "SECRET",
      "OEBPS/s.css": "SECRET",
      "OEBPS/s.js": "SECRET",
    };
    const { pack } = await read(files);
    expect(pack.files.map((file) => file.path)).toEqual(["OEBPS/content.opf", "OEBPS/a.xhtml"]);
    expect(JSON.stringify(pack)).not.toContain("SECRET");
  });

  it("reads the same book from an unpacked folder", async () => {
    const files = Object.entries(simple).map(([path, text]) => ({ path, file: new Blob([Buffer.from(text)]) }));
    const unpacked = await unpackBook(folderSource(files), parseXml);
    expect(unpacked.files).toEqual((await open(simple)).files);
  });

  it("finds the book inside one parent folder, and ignores other files", async () => {
    const inFolder = Object.fromEntries(Object.entries(simple).map(([path, text]) => [`My Book.epub/${path}`, text]));
    const files = { ...inFolder, "__MACOSX/My Book.epub/._mimetype": "x" };
    expect((await open(files)).files).toEqual((await open(simple)).files);
  });

  it.each(["../evil.txt", "/etc/passwd", "a/../../b", "a\\b", "C:/x"])("refuses the path %s", async (path) => {
    await expect(open({ ...simple, [path]: "x" })).rejects.toThrow(EpubError.UnsafePath);
    expect(() => folderSource([{ path, file: new Blob() }])).toThrow(EpubError.UnsafePath);
  });

  it("refuses a ZIP bomb that declares a small size", async () => {
    const bomb = { ...simple, "OEBPS/a.xhtml": Buffer.alloc(EPUB_LIMITS.maxTextFileBytes + 1, 32) };
    const file = zip(bomb, { declaredSize: 10 });
    expect(file.size).toBeLessThan(100_000);
    await expect(zipSource(file).then((source) => unpackBook(source, parseXml))).rejects.toThrow(EpubError.TooLarge);
  });

  it("refuses too many files and a file that is not a ZIP file", async () => {
    const many = Object.fromEntries(Array.from({ length: EPUB_LIMITS.maxEntries + 1 }, (_, i) => [`f${i}`, ""]));
    await expect(zipSource(zip(many))).rejects.toThrow(EpubError.TooManyFiles);
    await expect(zipSource(new Blob(["hello"]))).rejects.toThrow(EpubError.Invalid);
  });

  const encryption = (algorithm: string) =>
    `<encryption xmlns:enc="x"><enc:EncryptedData><enc:EncryptionMethod Algorithm="${algorithm}"/></enc:EncryptedData></encryption>`;

  it("refuses a book with DRM, and accepts a font that is only obfuscated", async () => {
    const path = "META-INF/encryption.xml";
    const aes = encryption("http://www.w3.org/2001/04/xmlenc#aes128-cbc");
    await expect(open({ ...simple, [path]: aes })).rejects.toThrow(EpubError.Drm);
    await expect(open({ ...simple, "META-INF/sinf.xml": "<sinf/>" })).rejects.toThrow(EpubError.Drm);
    await expect(zipSource(zip(simple, { flags: 1 }))).rejects.toThrow(EpubError.Drm);
    const font = encryption("http://www.idpf.org/2008/embedding");
    await expect(open({ ...simple, [path]: font })).resolves.toMatchObject({ title: "Test Book" });
  });

  it("refuses a text pack that a client changed", () => {
    const pack = { version: 1, opfPath: "a.opf", files: [{ path: "../a", text: "" }], pictures: [] };
    expect(() => parseTextPack(JSON.stringify(pack))).toThrow(EpubError.UnsafePath);
    expect(() => parseTextPack("{")).toThrow(EpubError.Invalid);
    const picture = { path: "iTunesMetadata.plist", width: 1, height: 1 };
    expect(() => parseTextPack(JSON.stringify({ ...pack, files: [], pictures: [picture] }))).toThrow(EpubError.Invalid);
  });
});
