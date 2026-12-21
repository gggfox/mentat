import type { Id } from "../../convex/_generated/dataModel";
import type { Source } from "../../convex/review/source";
import type { Grade } from "../../convex/review/validators";

export type MultipleChoice = {
  choices: string[];
  answerIndex: number;
  explanation?: string | undefined;
};

export type QueueCard = {
  cardId: Id<"cards">;
  factId: Id<"facts">;
  prompt: string;
  answer: string;
  tags: string[];
  multipleChoice?: MultipleChoice | undefined;
  source?: Source | undefined;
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

export type ReviewKeyAction = { type: "reveal" } | { type: "grade"; grade: Grade };

/** Maps a key press to an action. Keys 1 to 4 grade only after the Back shows. */
export function reviewKeyAction(key: string, revealed: boolean): ReviewKeyAction | null {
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
  return [
    ...new Set(
      text
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ];
}

/** Puts the Choices in a random order and moves the index of the correct Choice with them. */
export function shuffleChoices(
  { choices, answerIndex }: Pick<MultipleChoice, "choices" | "answerIndex">,
  random: () => number = Math.random,
): { choices: string[]; answerIndex: number } {
  const order = choices.map((_, index) => index);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return {
    choices: order.map((index) => choices[index]),
    answerIndex: order.indexOf(answerIndex),
  };
}

/** The grade that is selected after the user answers: Good when correct, Again when wrong. */
export function preselectedGrade(correct: boolean): Grade {
  return correct ? "good" : "again";
}

export type MultipleChoiceKeyAction =
  | { type: "pick"; index: number }
  | { type: "grade"; grade: Grade }
  | { type: "confirm" };

/** Maps a key press to an action. Keys 1 to 6 pick a Choice. After that, keys 1 to 4 grade and Enter keeps the selected grade. */
export function multipleChoiceKeyAction(
  key: string,
  answered: boolean,
  choiceCount: number,
): MultipleChoiceKeyAction | null {
  if (!answered) {
    const index = Number(key) - 1;
    return Number.isInteger(index) && index >= 0 && index < choiceCount ? { type: "pick", index } : null;
  }
  if (key === "Enter" || key === " ") return { type: "confirm" };
  const button = GRADE_BUTTONS.find((entry) => entry.key === key);
  return button ? { type: "grade", grade: button.grade } : null;
}

/** True when a key press goes to a field where the user types. */
export function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/** Splits a text with one Choice on each line into a list of Choices. */
export function parseChoiceLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}
