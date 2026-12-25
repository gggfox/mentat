import type { SourcePicture } from "./unpackBook";
import { PictureType } from "./pictureInfo";
import type { EncodePicture } from "./shrinkPictures";

export const encodePicture: EncodePicture = async (picture, { width, height }, quality) => {
  const image = await loadPicture(picture);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = "high";
    context.drawImage(image.source, 0, 0, width, height);
    const webp = await toBlob(canvas, PictureType.Webp, quality);
    return webp?.type === PictureType.Webp ? webp : await toBlob(canvas, PictureType.Jpeg, quality);
  } finally {
    image.close();
  }
};

type LoadedPicture = { source: CanvasImageSource; close(): void };

async function loadPicture(picture: SourcePicture): Promise<LoadedPicture> {
  if (picture.type !== PictureType.Svg) {
    const bitmap = await createImageBitmap(picture.blob);
    return { source: bitmap, close: () => bitmap.close() };
  }
  const url = URL.createObjectURL(picture.blob);
  const image = new Image(picture.width, picture.height);
  image.src = url;
  try {
    await image.decode();
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
  return { source: image, close: () => URL.revokeObjectURL(url) };
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, quality);
  });
}
