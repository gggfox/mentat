export const MAX_INTEREST_LINKS_PER_TAG = 1000;
export const DEFAULT_INTEREST_LIMIT = 20;
export const MAX_INTEREST_LIMIT = 50;

export type TagActivity = { name: string; count: number; lastSavedAt: number };

export function buildInterestProfile(tags: readonly TagActivity[], limit: number): TagActivity[] {
  return tags
    .filter((tag) => tag.count > 0)
    .sort((a, b) => b.count - a.count || b.lastSavedAt - a.lastSavedAt || a.name.localeCompare(b.name))
    .slice(0, Math.max(0, limit));
}
