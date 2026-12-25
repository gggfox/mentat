import type { Bytes } from "./source";

export const PictureType = {
  Png: "image/png",
  Jpeg: "image/jpeg",
  Gif: "image/gif",
  Webp: "image/webp",
  Svg: "image/svg+xml",
} as const;

export type PictureType = (typeof PictureType)[keyof typeof PictureType];
export type PictureInfo = { type: PictureType; width: number; height: number };

const SVG_DEFAULT = { width: 1200, height: 900 };
const SVG_HEAD_BYTES = 4096;

export function pictureInfo(bytes: Bytes): PictureInfo | null {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const found = pngInfo(view) ?? gifInfo(view) ?? webpInfo(view) ?? jpegInfo(view) ?? svgInfo(bytes);
    return found && found.width > 0 && found.height > 0 ? found : null;
  } catch {
    return null;
  }
}

function pngInfo(view: DataView): PictureInfo | null {
  if (view.getUint32(0) !== 0x89504e47) return null;
  return { type: PictureType.Png, width: view.getUint32(16), height: view.getUint32(20) };
}

function gifInfo(view: DataView): PictureInfo | null {
  if (view.getUint32(0) !== 0x47494638) return null;
  return { type: PictureType.Gif, width: view.getUint16(6, true), height: view.getUint16(8, true) };
}

function webpInfo(view: DataView): PictureInfo | null {
  if (view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57454250) return null;
  const type = PictureType.Webp;
  const chunk = view.getUint32(12);
  if (chunk === 0x56503858) {
    return { type, width: 1 + uint24(view, 24), height: 1 + uint24(view, 27) };
  }
  if (chunk === 0x5650384c) {
    const bits = view.getUint32(21, true);
    return { type, width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
  }
  return { type, width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
}

function uint24(view: DataView, at: number): number {
  return view.getUint16(at, true) | (view.getUint8(at + 2) << 16);
}

function jpegInfo(view: DataView): PictureInfo | null {
  if (view.getUint16(0) !== 0xffd8) return null;
  let at = 2;
  while (at + 9 < view.byteLength) {
    if (view.getUint8(at) !== 0xff) return null;
    const marker = view.getUint8(at + 1);
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) return { type: PictureType.Jpeg, width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

function svgInfo(bytes: Bytes): PictureInfo | null {
  const head = new TextDecoder().decode(bytes.subarray(0, SVG_HEAD_BYTES));
  const tag = /<(?:\w+:)?svg\b[^>]*>/i.exec(head)?.[0];
  if (!tag) return null;
  const type = PictureType.Svg;
  const box = /\bviewBox\s*=\s*["']([^"']+)["']/i
    .exec(tag)?.[1]
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  const width = svgLength(tag, "width") ?? box?.[2] ?? SVG_DEFAULT.width;
  const height = svgLength(tag, "height") ?? box?.[3] ?? SVG_DEFAULT.height;
  return { type, width: Math.round(width) || SVG_DEFAULT.width, height: Math.round(height) || SVG_DEFAULT.height };
}

function svgLength(tag: string, name: string): number | undefined {
  const value = new RegExp(`\\s${name}\\s*=\\s*["']\\s*([\\d.]+)(?:px|pt)?\\s*["']`, "i").exec(tag)?.[1];
  return value ? Number(value) : undefined;
}
