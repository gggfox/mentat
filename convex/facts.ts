import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { ErrorMessage, requireUser } from "./lib";
import {
  cardSpecsFor,
  factFieldsValidator,
  factTypeValidator,
  FactType,
  parseFactFields,
  type CardSpec,
  type FactFieldsInput,
} from "./review/fact";
import { tagKey } from "./library/tag";
import { newSchedule } from "./review/schedule";
import { deleteFactTags, getFactTagNames, setFactTagNames } from "./tags";
import { nowMs } from "./lib/time";
import { toArchiveState } from "./review/archive";
import {
  MAX_SOURCE_TITLE_LENGTH,
  parseSource,
  type Source,
  SourceError,
  SourceKind,
  sourceValidator,
} from "./review/source";
import { sectionLocation } from "./library/sectionPath";
import { sectionPath } from "./sections";
import { isBook } from "./study/rules";

async function parseFields(ctx: MutationCtx, userId: string, input: FactFieldsInput<Id<"documents">>) {
  const fields = parseFactFields(input);
  if (fields.documentId) {
    const document = await ctx.db.get(fields.documentId);
    if (document?.userId !== userId) {
      throw new Error(ErrorMessage.DocumentNotFound);
    }
  }
  return fields;
}

export async function getOwnFact(ctx: QueryCtx, userId: string, id: string): Promise<Doc<"facts">> {
  const factId = ctx.db.normalizeId("facts", id);
  const fact = factId ? await ctx.db.get(factId) : null;
  if (fact?.userId !== userId) throw new Error(ErrorMessage.FactNotFound);
  return fact;
}

function isSpec(card: Pick<Doc<"cards">, "direction" | "clozeIndex">, spec: CardSpec) {
  return card.direction === spec.direction && card.clozeIndex === spec.clozeIndex;
}

async function insertCard(ctx: MutationCtx, fact: Pick<Doc<"facts">, "_id" | "userId" | "archivedAt">, spec: CardSpec) {
  await ctx.db.insert("cards", {
    userId: fact.userId,
    factId: fact._id,
    ...spec,
    paused: false,
    ...(fact.archivedAt === undefined ? {} : { archived: true }),
    schedule: await newSchedule(nowMs()),
  });
}

async function deleteCard(ctx: MutationCtx, cardId: Id<"cards">) {
  const reviews = await ctx.db
    .query("reviews")
    .withIndex("by_cardId", (q) => q.eq("cardId", cardId))
    .collect();
  for (const review of reviews) await ctx.db.delete(review._id);
  await ctx.db.delete(cardId);
}

export async function getCards(ctx: MutationCtx, factId: Id<"facts">) {
  return ctx.db
    .query("cards")
    .withIndex("by_factId", (q) => q.eq("factId", factId))
    .collect();
}

export async function createFact(
  ctx: MutationCtx,
  userId: string,
  input: FactFieldsInput<Id<"documents">>,
): Promise<Id<"facts">> {
  const { tags, ...fields } = await parseFields(ctx, userId, input);
  const factId = await ctx.db.insert("facts", { userId, ...fields });
  await setFactTagNames(ctx, userId, factId, tags);
  for (const spec of cardSpecsFor(fields.type, fields.front)) {
    await insertCard(ctx, { _id: factId, userId }, spec);
  }
  return factId;
}

export async function updateFact(
  ctx: MutationCtx,
  userId: string,
  id: Id<"facts">,
  input: FactFieldsInput<Id<"documents">>,
): Promise<void> {
  const fact = await getOwnFact(ctx, userId, id);
  const { tags, ...fields } = await parseFields(ctx, userId, input);
  const { importId, archivedAt, archiveReason, archivedBy } = fact;
  await ctx.db.replace(id, {
    userId,
    ...fields,
    ...(importId === undefined ? {} : { importId }),
    ...(archivedAt === undefined ? {} : { archivedAt, archiveReason, archivedBy }),
  });
  await setFactTagNames(ctx, userId, id, tags);

  const specs = cardSpecsFor(fields.type, fields.front);
  const cards = await getCards(ctx, id);
  for (const card of cards) {
    if (!specs.some((spec) => isSpec(card, spec))) await deleteCard(ctx, card._id);
  }
  for (const spec of specs) {
    if (!cards.some((card) => isSpec(card, spec))) await insertCard(ctx, fact, spec);
  }
}

/** Saves a Fact and makes its Cards. Each Card is new and Due at once. */
export const create = mutation({
  args: factFieldsValidator,
  handler: async (ctx, args) => await createFact(ctx, await requireUser(ctx), args),
});

/**
 * Changes a Fact. The Cards keep their schedules.
 * A change of the Fact type adds the new Cards, and deletes the old Cards with their Reviews.
 * An edit of a Cloze Fact adds a Card for each new hidden part. It deletes the Card of each removed hidden part, with its Reviews.
 */
export const update = mutation({
  args: { id: v.id("facts"), ...factFieldsValidator },
  handler: async (ctx, { id, ...args }) => await updateFact(ctx, await requireUser(ctx), id, args),
});

const forUserFields = {
  userId: v.string(),
  documentId: v.optional(v.string()),
};

function toDocumentId(ctx: MutationCtx, id: string | undefined): Id<"documents"> | undefined {
  if (id === undefined) return undefined;
  const documentId = ctx.db.normalizeId("documents", id);
  if (!documentId) throw new Error(ErrorMessage.DocumentNotFound);
  return documentId;
}

async function sectionOrigin(ctx: MutationCtx, userId: string, id: string) {
  const sectionId = ctx.db.normalizeId("sections", id);
  const section = sectionId ? await ctx.db.get(sectionId) : null;
  const document = section ? await ctx.db.get(section.documentId) : null;
  if (!section || document?.userId !== userId) throw new ConvexError(ErrorMessage.SectionNotFound);
  if (!isBook(document.kind)) throw new ConvexError(SourceError.SectionNotInBook);
  const title = (document.title ?? document.fileName ?? "").slice(0, MAX_SOURCE_TITLE_LENGTH);
  const location = sectionLocation(await sectionPath(ctx, section));
  return { documentId: document._id, source: { kind: SourceKind.Book, title, ...(location ? { location } : {}) } };
}

type OriginInput = { documentId?: string; source?: Source; sectionId?: string };

async function factOrigin(ctx: MutationCtx, userId: string, { documentId, source, sectionId }: OriginInput) {
  if (sectionId === undefined) return { documentId: toDocumentId(ctx, documentId), source };
  if (source !== undefined) throw new ConvexError(SourceError.SourceAndSection);
  const origin = await sectionOrigin(ctx, userId, sectionId);
  if (documentId !== undefined && documentId !== origin.documentId) {
    throw new ConvexError(ErrorMessage.SectionNotFound);
  }
  return origin;
}

/** Saves a Fact for one user, for the MCP server. */
export const createForUser = internalMutation({
  args: {
    ...forUserFields,
    type: factTypeValidator,
    front: v.string(),
    back: v.optional(v.string()),
    choices: v.optional(v.array(v.string())),
    answerIndex: v.optional(v.number()),
    explanation: v.optional(v.string()),
    tags: v.array(v.string()),
    quote: v.optional(v.string()),
    source: v.optional(sourceValidator),
    sectionId: v.optional(v.string()),
  },
  handler: async (ctx, { userId, documentId, source, sectionId, ...args }) => {
    if (source === undefined && sectionId === undefined) throw new ConvexError(SourceError.Required);
    const origin = await factOrigin(ctx, userId, {
      ...(documentId === undefined ? {} : { documentId }),
      ...(source === undefined ? {} : { source }),
      ...(sectionId === undefined ? {} : { sectionId }),
    });
    return await createFact(ctx, userId, { ...args, ...origin });
  },
});

/** Changes some fields of a Fact of one user, for the MCP server. A field that is not given stays as it is. */
export const updateForUser = internalMutation({
  args: {
    ...forUserFields,
    id: v.string(),
    type: v.optional(factTypeValidator),
    front: v.optional(v.string()),
    back: v.optional(v.string()),
    choices: v.optional(v.array(v.string())),
    answerIndex: v.optional(v.number()),
    explanation: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    quote: v.optional(v.string()),
    source: v.optional(sourceValidator),
  },
  handler: async (ctx, { userId, id, documentId, ...changes }) => {
    const fact = await getOwnFact(ctx, userId, id);
    if (fact.archivedAt !== undefined) throw new Error(ErrorMessage.FactArchived);
    const type = changes.type ?? fact.type;
    const keepsChoices = type === FactType.MultipleChoice && fact.type === FactType.MultipleChoice;
    await updateFact(ctx, userId, fact._id, {
      type,
      front: changes.front ?? fact.front,
      back: changes.back ?? fact.back,
      choices: changes.choices ?? (keepsChoices ? fact.choices : undefined),
      answerIndex: changes.answerIndex ?? (keepsChoices ? fact.answerIndex : undefined),
      explanation: changes.explanation ?? (keepsChoices ? fact.explanation : undefined),
      tags: changes.tags ?? (await getFactTagNames(ctx, fact._id)),
      documentId: toDocumentId(ctx, documentId) ?? fact.documentId,
      quote: changes.quote ?? fact.quote,
      source: changes.source ?? fact.source,
    });
    return fact._id;
  },
});

/** Deletes a Fact with its Cards, their Reviews, and its Tag links. */
export async function deleteFactForever(ctx: MutationCtx, id: Id<"facts">): Promise<void> {
  for (const card of await getCards(ctx, id)) await deleteCard(ctx, card._id);
  await deleteFactTags(ctx, id);
  await ctx.db.delete(id);
}

export type PartialDelete = { done: boolean; deleted: number };

export async function deleteFactWithinLimit(ctx: MutationCtx, id: Id<"facts">, limit: number): Promise<PartialDelete> {
  let deleted = 0;
  for (const card of await getCards(ctx, id)) {
    const reviews = await ctx.db
      .query("reviews")
      .withIndex("by_cardId", (q) => q.eq("cardId", card._id))
      .take(limit - deleted);
    for (const review of reviews) await ctx.db.delete(review._id);
    deleted += reviews.length;
    if (deleted >= limit) return { done: false, deleted };
    await ctx.db.delete(card._id);
    deleted += 1;
  }
  await deleteFactTags(ctx, id);
  await ctx.db.delete(id);
  return { done: true, deleted: deleted + 1 };
}

export const remove = mutation({
  args: { id: v.id("facts") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    await getOwnFact(ctx, userId, id);
    await deleteFactForever(ctx, id);
  },
});

export const setSource = mutation({
  args: { id: v.id("facts"), source: v.optional(sourceValidator) },
  handler: async (ctx, { id, source }) => {
    const userId = await requireUser(ctx);
    const fact = await getOwnFact(ctx, userId, id);
    if (fact.archivedAt !== undefined) throw new Error(ErrorMessage.FactArchived);
    await ctx.db.patch(id, { source: source === undefined ? undefined : parseSource(source) });
  },
});

export const MAX_SEARCH_FACTS = 50;
export const DEFAULT_SEARCH_FACTS = 20;
export const MAX_SCANNED_FACTS = 2000;

export async function toFactView(ctx: QueryCtx, fact: Doc<"facts">) {
  return {
    id: fact._id,
    type: fact.type,
    front: fact.front,
    back: fact.back,
    choices: fact.choices,
    answerIndex: fact.answerIndex,
    explanation: fact.explanation,
    tags: await getFactTagNames(ctx, fact._id),
    documentId: fact.documentId,
    quote: fact.quote,
    source: fact.source,
  };
}

async function candidateFacts(ctx: QueryCtx, userId: string, tag: string | undefined) {
  if (tag === undefined) {
    return await ctx.db
      .query("facts")
      .withIndex("by_userId_and_archivedAt", (q) => q.eq("userId", userId).eq("archivedAt", undefined))
      .take(MAX_SCANNED_FACTS);
  }
  const tagDoc = await ctx.db
    .query("tags")
    .withIndex("by_userId_and_key", (q) => q.eq("userId", userId).eq("key", tagKey(tag)))
    .unique();
  if (!tagDoc) return [];
  const links = await ctx.db
    .query("factTags")
    .withIndex("by_tagId", (q) => q.eq("tagId", tagDoc._id))
    .take(MAX_SCANNED_FACTS);
  const facts: Doc<"facts">[] = [];
  for (const link of links) {
    const fact = await ctx.db.get(link.factId);
    if (fact?.userId === userId && fact.archivedAt === undefined) facts.push(fact);
  }
  return facts;
}

/**
 * Finds Facts of one user, for the MCP server. `text` matches the Front or the Back, ignoring case.
 * `tag` keeps the Facts with that Tag. The search reads at most MAX_SCANNED_FACTS Facts.
 */
export const searchForUser = internalQuery({
  args: {
    userId: v.string(),
    text: v.optional(v.string()),
    tag: v.optional(v.string()),
    limit: v.number(),
  },
  handler: async (ctx, { userId, text, tag, limit }) => {
    const needle = text?.trim().toLowerCase();
    const found: Doc<"facts">[] = [];
    for (const fact of await candidateFacts(ctx, userId, tag?.trim())) {
      if (needle && !fact.front.toLowerCase().includes(needle) && !fact.back.toLowerCase().includes(needle)) {
        continue;
      }
      found.push(fact);
      if (found.length >= Math.min(limit, MAX_SEARCH_FACTS)) break;
    }
    return await Promise.all(found.map((fact) => toFactView(ctx, fact)));
  },
});

/** Gets one Fact of one user, for the MCP server. */
export const getForUser = internalQuery({
  args: { userId: v.string(), id: v.string() },
  handler: async (ctx, { userId, id }) => {
    const fact = await getOwnFact(ctx, userId, id);
    return { ...(await toFactView(ctx, fact)), archive: toArchiveState(fact) };
  },
});
