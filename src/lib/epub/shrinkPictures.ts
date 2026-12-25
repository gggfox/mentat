import { EPUB_LIMITS, EpubError } from "../../../convex/library/epub/limits";
import type { SourcePicture } from "./unpackBook";
import { PictureType } from "./pictureInfo";

export type ShrinkProfile = { maxSide: number; quality: number };
export type ShrunkPicture = { path: string; blob: Blob; width: number; height: number };
export type EncodePicture = (
  picture: SourcePicture,
  size: { width: number; height: number },
  quality: number,
) => Promise<Blob | null>;

export const SHRINK_PROFILES: readonly ShrinkProfile[] = [
  { maxSide: 2000, quality: 0.85 },
  { maxSide: 1600, quality: 0.8 },
  { maxSide: 1200, quality: 0.75 },
];

export type ShrinkOptions = {
  encode: EncodePicture;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
};

export async function shrinkPictures(
  pictures: readonly SourcePicture[],
  options: ShrinkOptions,
): Promise<ShrunkPicture[]> {
  for (const profile of SHRINK_PROFILES) {
    const shrunk = await shrinkAll(pictures, profile, options);
    if (shrunk) return shrunk;
  }
  throw new Error(EpubError.PicturesTooLarge);
}

async function shrinkAll(
  pictures: readonly SourcePicture[],
  profile: ShrinkProfile,
  { encode, onProgress, signal }: ShrinkOptions,
): Promise<ShrunkPicture[] | null> {
  const shrunk: ShrunkPicture[] = [];
  let bytes = 0;
  for (const [index, picture] of pictures.entries()) {
    signal?.throwIfAborted();
    const small = await shrinkOne(picture, profile, encode);
    if (small) {
      bytes += small.blob.size;
      if (bytes > EPUB_LIMITS.maxPicturesBytes || small.blob.size > EPUB_LIMITS.maxPictureBytes) return null;
      shrunk.push(small);
    }
    onProgress?.(index + 1, pictures.length);
  }
  return shrunk;
}

export function targetSize(picture: Pick<SourcePicture, "type" | "width" | "height">, maxSide: number) {
  const scale = maxSide / Math.max(picture.width, picture.height);
  const factor = picture.type === PictureType.Svg ? scale : Math.min(1, scale);
  return {
    width: Math.max(1, Math.round(picture.width * factor)),
    height: Math.max(1, Math.round(picture.height * factor)),
  };
}

async function shrinkOne(
  picture: SourcePicture,
  profile: ShrinkProfile,
  encode: EncodePicture,
): Promise<ShrunkPicture | null> {
  const size = targetSize(picture, profile.maxSide);
  const blob = await encode(picture, size, profile.quality).catch(() => null);
  const canKeep = picture.type !== PictureType.Svg && size.width === picture.width;
  if (canKeep && (!blob || blob.size >= picture.blob.size)) {
    return { path: picture.path, blob: picture.blob, width: picture.width, height: picture.height };
  }
  return blob ? { path: picture.path, blob, ...size } : null;
}
