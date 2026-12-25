import type { TextPack } from "../../../convex/library/epub/textPack";
import type { ParseXml } from "../../../convex/library/epub/xml";
import { type UnpackedBook, unpackBook } from "./unpackBook";
import { encodePicture } from "./encodePicture";
import { type ShrinkOptions, type ShrunkPicture, shrinkPictures } from "./shrinkPictures";
import type { EpubSource } from "./source";

export type PreparedBook = { title: string; pack: TextPack; pictures: ShrunkPicture[]; skippedPictures: number };

const parseInBrowser: ParseXml = (text) => {
  const parser = new DOMParser();
  const xml = parser.parseFromString(text, "application/xhtml+xml");
  return xml.querySelector("parsererror") ? parser.parseFromString(text, "text/html") : xml;
};

export async function prepareBook(
  source: EpubSource,
  options: Omit<ShrinkOptions, "encode"> = {},
): Promise<PreparedBook> {
  const book = await unpackBook(source, parseInBrowser);
  const pictures = await shrinkPictures(book.pictures, { ...options, encode: encodePicture });
  return { title: book.title, pack: textPack(book, pictures), pictures, skippedPictures: book.skippedPictures };
}

export function textPack(book: UnpackedBook, pictures: readonly ShrunkPicture[]): TextPack {
  return {
    version: 1,
    opfPath: book.opfPath,
    files: book.files,
    pictures: pictures.map(({ path, width, height }) => ({ path, width, height })),
  };
}
