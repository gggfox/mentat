import { v } from "convex/values";
import { parseTagNames } from "../library/tag";

/** The kind of a Fact. It sets the Cards that the Fact makes. See GLOSSARY.md. */
export const FactType = {
  Basic: "basic",
  BasicReverse: "basicReverse",
} as const;

export type FactType = (typeof FactType)[keyof typeof FactType];

export const factTypeValidator = v.union(
  v.literal(FactType.Basic),
  v.literal(FactType.BasicReverse)
);

/** The side of the Fact that a Card shows first. */
export const CardDirection = {
  FrontToBack: "frontToBack",
  BackToFront: "backToFront",
} as const;

export type CardDirection = (typeof CardDirection)[keyof typeof CardDirection];

export const cardDirectionValidator = v.union(
  v.literal(CardDirection.FrontToBack),
  v.literal(CardDirection.BackToFront)
);

const DIRECTIONS_BY_TYPE: Record<FactType, readonly CardDirection[]> = {
  [FactType.Basic]: [CardDirection.FrontToBack],
  [FactType.BasicReverse]: [CardDirection.FrontToBack, CardDirection.BackToFront],
};

/** The Cards that a Fact of this type makes, one for each direction. */
export function cardDirectionsFor(type: FactType): readonly CardDirection[] {
  return DIRECTIONS_BY_TYPE[type];
}

export const MAX_FIELD_LENGTH = 10_000;

export const FactError = {
  EmptyFront: "The Front is empty",
  EmptyBack: "The Back is empty",
  FieldTooLong: `A field has more than ${MAX_FIELD_LENGTH} characters`,
  QuoteWithoutDocument: "A Quote needs a Document",
} as const;

export const factFieldsValidator = {
  type: factTypeValidator,
  front: v.string(),
  back: v.string(),
  tags: v.array(v.string()),
  documentId: v.optional(v.id("documents")),
  quote: v.optional(v.string()),
};

export interface FactFieldsInput<DocumentId> {
  type: FactType;
  front: string;
  back: string;
  tags: string[];
  documentId?: DocumentId;
  quote?: string;
}

/** Trims the fields, cleans the Tag names, and refuses a Fact that breaks a limit. */
export function parseFactFields<DocumentId>(
  input: FactFieldsInput<DocumentId>
): FactFieldsInput<DocumentId> {
  const front = input.front.trim();
  const back = input.back.trim();
  const quote = input.quote?.trim() || undefined;
  if (!front) throw new Error(FactError.EmptyFront);
  if (!back) throw new Error(FactError.EmptyBack);
  for (const field of [front, back, quote ?? ""]) {
    if (field.length > MAX_FIELD_LENGTH) throw new Error(FactError.FieldTooLong);
  }
  if (quote && !input.documentId) throw new Error(FactError.QuoteWithoutDocument);

  const tags = parseTagNames(input.tags);

  return { type: input.type, front, back, tags, documentId: input.documentId, quote };
}
