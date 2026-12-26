export const MIN_TAGS = 1;
export const MAX_TAGS = 5;
export const MAX_TAG_LENGTH = 50;
export const MAX_TAGS_PER_USER = 500;
export const MAX_MERGE_DOCUMENTS = 1000;

export const TagError = {
  TooFewTags: `Add at least ${MIN_TAGS} Tag`,
  TooManyTags: `Use at most ${MAX_TAGS} Tags`,
  TagTooLong: `A Tag has at most ${MAX_TAG_LENGTH} characters`,
  RepeatedTag: "A Tag is in the list two times",
  TooManyUserTags: `You can have at most ${MAX_TAGS_PER_USER} Tags. Merge some Tags first.`,
  TagNotFound: "Tag not found",
  MergeIntoSelf: "Select two different Tags",
  MergeTooLarge: `A Tag merge can change at most ${MAX_MERGE_DOCUMENTS} Documents, ${MAX_MERGE_DOCUMENTS} Facts and ${MAX_MERGE_DOCUMENTS} Bookmarks`,
} as const;

const CONTROL_CHARACTERS = /\p{Cc}/gu;

export function cleanTagName(name: string): string {
  return name.replace(CONTROL_CHARACTERS, " ").replace(/\s+/g, " ").trim();
}

export function tagKey(name: string): string {
  return cleanTagName(name).toLowerCase();
}

/**
 * Cleans an ordered list of Tag names.
 * It refuses an empty name, zero Tags, more than five Tags, a long Tag, and a repeated Tag.
 */
export function parseTagNames(names: readonly string[]): string[] {
  const cleaned = names.map(cleanTagName);
  if (cleaned.some((name) => !name) || cleaned.length < MIN_TAGS) {
    throw new Error(TagError.TooFewTags);
  }
  if (cleaned.length > MAX_TAGS) throw new Error(TagError.TooManyTags);
  if (cleaned.some((name) => name.length > MAX_TAG_LENGTH)) {
    throw new Error(TagError.TagTooLong);
  }
  if (new Set(cleaned.map(tagKey)).size !== cleaned.length) {
    throw new Error(TagError.RepeatedTag);
  }
  return cleaned;
}

/**
 * Puts the Tag `into` in the place of the Tag `from`.
 * When the list has the two Tags, `into` stays only at the better position.
 */
export function mergeTagList<T>(tags: readonly T[], from: T, into: T): T[] {
  const merged: T[] = [];
  for (const tag of tags) {
    const next = tag === from ? into : tag;
    if (!merged.includes(next)) merged.push(next);
  }
  return merged;
}
