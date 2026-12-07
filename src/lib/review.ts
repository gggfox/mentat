import type { Id } from "../../convex/_generated/dataModel";
import type { Grade } from "../../convex/review/validators";

export type QueueCard = {
  cardId: Id<"cards">;
  factId: Id<"facts">;
  prompt: string;
  answer: string;
  tags: string[];
};

export type ReviewQueue = {
  newCards: QueueCard[];
  dueCards: QueueCard[];
};

export const GRADE_BUTTONS: readonly { key: string; grade: Grade; label: string }[] = [
  { key: "1", grade: "again", label: "Again" },
  { key: "2", grade: "hard", label: "Hard" },
  { key: "3", grade: "good", label: "Good" },
  { key: "4", grade: "easy", label: "Easy" },
];

export type ReviewKeyAction =
  | { type: "reveal" }
  | { type: "grade"; grade: Grade };

/** Maps a key press to an action. Keys 1 to 4 grade only after the Back shows. */
export function reviewKeyAction(
  key: string,
  revealed: boolean
): ReviewKeyAction | null {
  if (!revealed) {
    return key === " " || key === "Enter" ? { type: "reveal" } : null;
  }
  const button = GRADE_BUTTONS.find((entry) => entry.key === key);
  return button ? { type: "grade", grade: button.grade } : null;
}

/** The Cards to review, in order: Due Cards first, then new Cards. Filters by Tag. */
export function buildQueue(queue: ReviewQueue, tag: string | null): QueueCard[] {
  const cards = [...queue.dueCards, ...queue.newCards];
  return tag ? cards.filter((card) => card.tags.includes(tag)) : cards;
}

/** The Tags in the queue, sorted, without duplicates. */
export function queueTags(queue: ReviewQueue): string[] {
  const tags = new Set<string>();
  for (const card of [...queue.dueCards, ...queue.newCards]) {
    for (const tag of card.tags) tags.add(tag);
  }
  return [...tags].sort((a, b) => a.localeCompare(b));
}

/** Splits a text of Tags that the user types, with commas, into a list of Tags. */
export function parseTagInput(text: string): string[] {
  return [...new Set(text.split(",").map((tag) => tag.trim()).filter(Boolean))];
}
