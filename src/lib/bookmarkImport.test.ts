import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  IMPORT_LIMITS,
  importInBatches,
  ImportMessage,
  parseBookmarkFile,
  readBookmarkFile,
  type ImportItem,
} from "./bookmarkImport";

function fixture(name: string): string {
  return readFileSync(join(__dirname, "__fixtures__", `bookmarks-${name}.html`), "utf8");
}

function items(html: string): ImportItem[] {
  const parsed = parseBookmarkFile(html);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.items;
}

function rows(name: string): string[] {
  return items(fixture(name)).map((item) => `${item.folder.join("/")} | ${item.title} | ${item.url}`);
}

function links(count: number): string {
  const anchors = Array.from({ length: count }, (_, i) => `<DT><A HREF="https://example.com/${i}">L${i}</A>`);
  return `<DL><p>${anchors.join("\n")}</DL>`;
}

describe("the export formats of browsers", () => {
  it("keeps the folders of Chrome", () => {
    expect(rows("chrome")).toEqual([
      "Bookmarks bar | News & more | https://example.com/news",
      "Bookmarks bar/Dev | Docs <main> | https://developer.example.org/docs",
      "Bookmarks bar | After Dev | https://example.com/after-dev",
      " | Other bookmark | https://example.com/other",
    ]);
  });

  it("keeps the folders of Zen and blanks a place: link", () => {
    expect(rows("zen")).toEqual([
      " |  | ",
      "Reading | A | https://example.net/a",
      "Reading | B | https://example.net/b",
      "Bookmarks Toolbar | Toolbar link | https://example.net/toolbar",
      " | Root link | https://example.net/root",
    ]);
  });

  it("keeps the folders of Safari, which has no outer list", () => {
    expect(rows("safari")).toEqual([
      "Favorites | Favorite page | https://example.com/fav",
      "Favorites/Trips | Trip page | https://example.com/trip",
      " | Loose page | https://example.com/loose",
      "Reading List | Read later | https://example.com/later",
    ]);
  });
});

describe("an untrusted file", () => {
  it("runs nothing, loads nothing and keeps no unsafe link", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const parsed = items(fixture("hostile"));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(Reflect.get(globalThis, "bookmarkPwned")).toBeUndefined();
    expect(parsed.filter((item) => item.url !== "")).toEqual([
      { url: "https://example.com/safe", title: "Bold title", folder: ["<img src=x onerror=alert(1)>"] },
    ]);
    expect(parsed.filter((item) => item.url === "")).toHaveLength(4);
    expect(JSON.stringify(parsed)).not.toMatch(/javascript:|data:|file:|evil\.example/i);
  });

  it("cuts a long title and a deep folder", () => {
    const folders = Array.from({ length: 12 }, (_, i) => `<DT><H3>${"n".repeat(200)}${i}</H3><DL><p>`).join("");
    const [item] = items(`<DL>${folders}<DT><A HREF="https://example.com/x">${"t".repeat(900)}</A>`);
    expect(item?.title).toHaveLength(500);
    expect(item?.folder).toHaveLength(10);
    expect(item?.folder[0]).toHaveLength(100);
  });
});

describe("the limits of one import", () => {
  it("accepts 5,000 links and refuses 5,001", () => {
    expect(items(links(IMPORT_LIMITS.links))).toHaveLength(IMPORT_LIMITS.links);
    expect(parseBookmarkFile(links(IMPORT_LIMITS.links + 1))).toEqual({ ok: false, error: ImportMessage.TooManyLinks });
  });

  it("does not read a file over 5 MB", async () => {
    const text = vi.fn(async () => links(1));
    expect(await readBookmarkFile({ size: IMPORT_LIMITS.fileBytes + 1, text })).toEqual({
      ok: false,
      error: ImportMessage.FileTooLarge,
    });
    expect(text).not.toHaveBeenCalled();
  });

  it("says when a file has no bookmarks", () => {
    expect(parseBookmarkFile("<p>Hello</p>")).toEqual({ ok: false, error: ImportMessage.NoLinks });
  });

  it("sends 100 links in one batch under one import", async () => {
    const send = vi.fn(async ({ items: batch }: { importId?: string; items: ImportItem[] }) => ({
      importId: "one",
      counts: { added: batch.length, duplicate: 0, archived: 0, refused: 0 },
    }));
    await importInBatches(items(links(250)), send);
    expect(send.mock.calls.map(([args]) => [args.importId, args.items.length])).toEqual([
      [undefined, 100],
      ["one", 100],
      ["one", 50],
    ]);
  });

  it("stops at the first batch that fails and keeps the counts", async () => {
    const counts = { added: 100, duplicate: 0, archived: 0, refused: 0 };
    const failure = new Error("full");
    const send = vi.fn().mockResolvedValueOnce({ importId: "one", counts }).mockRejectedValue(failure);
    expect(await importInBatches(items(links(300)), send)).toEqual({ sent: 100, counts, failure });
    expect(send).toHaveBeenCalledTimes(2);
  });
});
