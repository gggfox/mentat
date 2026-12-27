export const TAB_SECTIONS = [
  "trips",
  "habits",
  "review",
  "weight",
  "library",
  "study",
  "bookmarks",
  "profile",
] as const;

export type TabSectionId = (typeof TAB_SECTIONS)[number];

export const ADMIN_ONLY_SECTIONS: readonly TabSectionId[] = ["library", "study", "bookmarks"];

export const PINNED_COUNT = 4;

export const DEFAULT_PINNED: readonly TabSectionId[] = ["trips", "habits", "review", "weight"];

export function isTabSectionId(value: unknown): value is TabSectionId {
  return TAB_SECTIONS.some((id) => id === value);
}
