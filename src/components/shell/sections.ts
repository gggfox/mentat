import type { LinkProps } from "@tanstack/react-router";
import { ADMIN_ONLY_SECTIONS, TAB_SECTIONS, type TabSectionId } from "../../../convex/lib/tabSections";
import type { TabItem } from "./TabNav";

export type Section = TabItem & { id: TabSectionId };

const SECTION_BY_ID: Record<TabSectionId, Omit<Section, "id">> = {
  trips: { to: "/", label: "Trips", icon: "trips" },
  habits: { to: "/habits", label: "Habits", icon: "habits" },
  review: { to: "/review", label: "Review", icon: "review" },
  weight: { to: "/weight", label: "Weight", icon: "weight" },
  library: { to: "/library", label: "Library", icon: "library" },
  study: { to: "/study", label: "Study", icon: "study" },
  bookmarks: { to: "/bookmarks", label: "Bookmarks", icon: "bookmarks" },
  profile: { to: "/profile", label: "Profile", icon: "profile" },
};

export const SECTIONS: readonly Section[] = TAB_SECTIONS.map((id) => ({ id, ...SECTION_BY_ID[id] }));

export const MORE_TAB: TabItem = { to: "/more" satisfies NonNullable<LinkProps["to"]>, label: "More", icon: "more" };

export function sectionById(id: TabSectionId): Section {
  return { id, ...SECTION_BY_ID[id] };
}

export function canOpenSection(id: TabSectionId, isAdmin: boolean): boolean {
  return isAdmin || !ADMIN_ONLY_SECTIONS.includes(id);
}
