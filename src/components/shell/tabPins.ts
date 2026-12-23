import { DEFAULT_PINNED, isTabSectionId, PINNED_COUNT, type TabSectionId } from "../../../convex/lib/tabSections";

export function parseSavedPins(value: unknown): TabSectionId[] | null {
  if (!Array.isArray(value)) return null;
  const ids: TabSectionId[] = [];
  for (const entry of value) if (isTabSectionId(entry) && !ids.includes(entry)) ids.push(entry);
  return ids;
}

export function resolvePins(
  saved: readonly TabSectionId[] | null,
  canOpen: (id: TabSectionId) => boolean,
): TabSectionId[] {
  const pins = (saved ?? DEFAULT_PINNED).filter(canOpen).slice(0, PINNED_COUNT);
  for (const id of DEFAULT_PINNED) {
    if (pins.length >= PINNED_COUNT) break;
    if (!pins.includes(id) && canOpen(id)) pins.push(id);
  }
  return pins;
}

export function movePin(pins: readonly TabSectionId[], index: number, by: -1 | 1): TabSectionId[] {
  const target = index + by;
  const moved = pins[index];
  const other = pins[target];
  if (moved === undefined || other === undefined) return [...pins];
  const next = [...pins];
  next[index] = other;
  next[target] = moved;
  return next;
}

export function replacePin(pins: readonly TabSectionId[], out: TabSectionId, into: TabSectionId): TabSectionId[] {
  return pins.map((id) => (id === out ? into : id));
}
