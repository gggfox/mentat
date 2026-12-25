import { z } from "zod";
import { EPUB_LIMITS, EpubError } from "./limits";
import { assertSafePath, isForbiddenFile } from "./paths";

const pictureSchema = z.object({
  path: z.string().max(EPUB_LIMITS.maxPathLength),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

const textPackSchema = z.object({
  version: z.literal(1),
  opfPath: z.string().max(EPUB_LIMITS.maxPathLength),
  files: z.array(z.object({ path: z.string().max(EPUB_LIMITS.maxPathLength), text: z.string() })),
  pictures: z.array(pictureSchema).max(EPUB_LIMITS.maxPictures),
});

export type TextPack = z.infer<typeof textPackSchema>;
export type PackPicture = z.infer<typeof pictureSchema>;

export function parseTextPack(json: string): TextPack {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error(EpubError.Invalid);
  }
  const parsed = textPackSchema.safeParse(raw);
  if (!parsed.success) throw new Error(EpubError.Invalid);
  const pack = parsed.data;
  if (pack.files.length > EPUB_LIMITS.maxTextFiles) throw new Error(EpubError.TooManyFiles);
  for (const { path } of [...pack.files, ...pack.pictures]) {
    assertSafePath(path);
    if (isForbiddenFile(path)) throw new Error(EpubError.Invalid);
  }
  const chars = pack.files.reduce((sum, file) => sum + file.text.length, 0);
  if (chars > EPUB_LIMITS.maxTextBytes) throw new Error(EpubError.TooLarge);
  return pack;
}
