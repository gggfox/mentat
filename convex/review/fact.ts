import { v } from "convex/values";
import { parseTagNames } from "../library/tag";

/** The kind of a Fact. It sets the Cards that the Fact makes. See GLOSSARY.md. */
export const FactType = {
  Basic: "basic",
  BasicReverse: "basicReverse",
  MultipleChoice: "multipleChoice",
} as const;

export type FactType = (typeof FactType)[keyof typeof FactType];

export const factTypeValidator = v.union(
  v.literal(FactType.Basic),
  v.literal(FactType.BasicReverse),
  v.literal(FactType.MultipleChoice),
);

/** The side of the Fact that a Card shows first. */
export const CardDirection = {
  FrontToBack: "frontToBack",
  BackToFront: "backToFront",
} as const;

export type CardDirection = (typeof CardDirection)[keyof typeof CardDirection];

export const cardDirectionValidator = v.union(
  v.literal(CardDirection.FrontToBack),
  v.literal(CardDirection.BackToFront),
);

const DIRECTIONS_BY_TYPE: Record<FactType, readonly CardDirection[]> = {
  [FactType.Basic]: [CardDirection.FrontToBack],
  [FactType.BasicReverse]: [CardDirection.FrontToBack, CardDirection.BackToFront],
  [FactType.MultipleChoice]: [CardDirection.FrontToBack],
};

/** The Cards that a Fact of this type makes, one for each direction. */
export function cardDirectionsFor(type: FactType): readonly CardDirection[] {
  return DIRECTIONS_BY_TYPE[type];
}

export const MAX_FIELD_LENGTH = 10_000;
export const MIN_CHOICES = 2;
export const MAX_CHOICES = 6;

export const FactError = {
  EmptyFront: "The Front is empty",
  EmptyBack: "The Back is empty",
  FieldTooLong: `A field has more than ${MAX_FIELD_LENGTH} characters`,
  QuoteWithoutDocument: "A Quote needs a Document",
  ChoiceCount: `A Multiple choice Fact needs ${MIN_CHOICES} to ${MAX_CHOICES} Choices`,
  EmptyChoice: "A Choice is empty",
  DuplicateChoice: "Two Choices are the same",
  AnswerOutOfRange: "The Answer must be the index of a Choice",
  ChoicesOnWrongType: "Only a Multiple choice Fact has Choices, an Answer, or an Explanation",
} as const;

export const factFieldsValidator = {
  type: factTypeValidator,
  front: v.string(),
  back: v.optional(v.string()),
  tags: v.array(v.string()),
  documentId: v.optional(v.id("documents")),
  quote: v.optional(v.string()),
  choices: v.optional(v.array(v.string())),
  answerIndex: v.optional(v.number()),
  explanation: v.optional(v.string()),
};

export interface FactFieldsInput<DocumentId> {
  type: FactType;
  front: string;
  back?: string | undefined;
  tags: string[];
  documentId?: DocumentId | undefined;
  quote?: string | undefined;
  choices?: string[] | undefined;
  answerIndex?: number | undefined;
  explanation?: string | undefined;
}

export interface ParsedFactFields<DocumentId> extends FactFieldsInput<DocumentId> {
  back: string;
}

function parseChoices(input: FactFieldsInput<unknown>) {
  const choices = input.choices?.map((choice) => choice.trim());
  const answerIndex = input.answerIndex;
  if (!choices || choices.length < MIN_CHOICES || choices.length > MAX_CHOICES) {
    throw new Error(FactError.ChoiceCount);
  }
  if (choices.some((choice) => !choice)) throw new Error(FactError.EmptyChoice);
  if (new Set(choices).size !== choices.length) throw new Error(FactError.DuplicateChoice);
  if (answerIndex === undefined || !Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= choices.length) {
    throw new Error(FactError.AnswerOutOfRange);
  }
  return { choices, answerIndex };
}

/**
 * Trims the fields, cleans the Tag names, and refuses a Fact that breaks a limit.
 * A Multiple choice Fact saves the text of the correct Choice as its Back.
 */
export function parseFactFields<DocumentId>(input: FactFieldsInput<DocumentId>): ParsedFactFields<DocumentId> {
  const front = input.front.trim();
  const quote = input.quote?.trim() || undefined;
  if (!front) throw new Error(FactError.EmptyFront);
  if (quote && !input.documentId) throw new Error(FactError.QuoteWithoutDocument);

  const tags = parseTagNames(input.tags);
  const base = { type: input.type, front, tags, documentId: input.documentId, quote };

  let parsed: ParsedFactFields<DocumentId>;
  if (input.type === FactType.MultipleChoice) {
    const { choices, answerIndex } = parseChoices(input);
    const explanation = input.explanation?.trim() || undefined;
    parsed = { ...base, back: choices[answerIndex], choices, answerIndex, explanation };
  } else {
    if (input.choices !== undefined || input.answerIndex !== undefined || input.explanation !== undefined) {
      throw new Error(FactError.ChoicesOnWrongType);
    }
    const back = (input.back ?? "").trim();
    if (!back) throw new Error(FactError.EmptyBack);
    parsed = { ...base, back };
  }

  const fields = [parsed.front, parsed.back, parsed.quote, parsed.explanation, ...(parsed.choices ?? [])];
  for (const field of fields) {
    if ((field ?? "").length > MAX_FIELD_LENGTH) throw new Error(FactError.FieldTooLong);
  }
  return parsed;
}
