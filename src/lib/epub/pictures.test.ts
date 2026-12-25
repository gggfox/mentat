import { describe, expect, it } from "vitest";
import { EPUB_LIMITS, EpubError } from "../../../convex/library/epub/limits";
import { png } from "../../../tests/support/epubFixture";
import { pictureInfo } from "./pictureInfo";
import { type EncodePicture, SHRINK_PROFILES, shrinkPictures, targetSize } from "./shrinkPictures";
import type { SourcePicture } from "./unpackBook";

const bytes = (...values: number[]) => Uint8Array.from(values);
const svg = (text: string) => pictureInfo(new TextEncoder().encode(text));

function source(size: number, change: Partial<SourcePicture> = {}): SourcePicture {
  const blob = new Blob([new Uint8Array(size)], { type: "image/png" });
  return { path: "a.png", type: "image/png", width: 3000, height: 1500, blob, ...change };
}

describe("pictureInfo", () => {
  it("reads the size from the header", () => {
    expect(pictureInfo(Uint8Array.from(png(640, 480)))).toEqual({ type: "image/png", width: 640, height: 480 });
    const jpeg = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc2, 0, 17, 8, 1, 0, 2, 0, 3, 0);
    expect(pictureInfo(jpeg)).toEqual({ type: "image/jpeg", width: 512, height: 256 });
    const gif = bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 10, 0, 20, 0);
    expect(pictureInfo(gif)).toEqual({ type: "image/gif", width: 10, height: 20 });
    expect(svg('<svg viewBox="0 0 40 30">')).toEqual({ type: "image/svg+xml", width: 40, height: 30 });
    expect(svg('<svg width="100%" height="50px">')).toMatchObject({ width: 1200, height: 50 });
  });

  it("refuses a file that is not a picture", () => {
    expect(pictureInfo(bytes(1, 2, 3))).toBeNull();
    expect(svg("<html>no picture</html>")).toBeNull();
  });
});

describe("shrinkPictures", () => {
  const encodeTo =
    (size: number): EncodePicture =>
    async () =>
      new Blob([new Uint8Array(size)], { type: "image/webp" });

  it("makes a large picture smaller and an SVG as large as the limit", () => {
    expect(targetSize(source(1), 2000)).toEqual({ width: 2000, height: 1000 });
    expect(targetSize({ type: "image/png", width: 300, height: 200 }, 2000)).toEqual({ width: 300, height: 200 });
    expect(targetSize({ type: "image/svg+xml", width: 40, height: 30 }, 2000)).toEqual({ width: 2000, height: 1500 });
  });

  it("keeps the original when the new file is not smaller", async () => {
    const small = source(10, { width: 300, height: 200 });
    const [picture] = await shrinkPictures([small], { encode: encodeTo(20) });
    expect(picture).toEqual({ path: "a.png", blob: small.blob, width: 300, height: 200 });
  });

  it("uses a stronger profile when the book is over the limit, then stops", async () => {
    const pictures = Array.from({ length: 20 }, () => source(1));
    const tooLarge = EPUB_LIMITS.maxPicturesBytes / 20 + 1;
    const sides: number[] = [];
    const encode: EncodePicture = async (_picture, { width }) => {
      sides.push(width);
      return new Blob([new Uint8Array(width === 2000 ? tooLarge : 10)], { type: "image/webp" });
    };
    const shrunk = await shrinkPictures(pictures, { encode });
    expect(shrunk).toHaveLength(20);
    expect(new Set(sides)).toEqual(new Set(SHRINK_PROFILES.slice(0, 2).map((profile) => profile.maxSide)));
    await expect(shrinkPictures(pictures, { encode: encodeTo(tooLarge) })).rejects.toThrow(EpubError.PicturesTooLarge);
  });

  it("stops when the user cancels", async () => {
    const signal = AbortSignal.abort();
    await expect(shrinkPictures([source(1)], { encode: encodeTo(1), signal })).rejects.toThrow();
  });
});
