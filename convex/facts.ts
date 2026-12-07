import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, type MutationCtx } from "./_generated/server";
import { ErrorMessage, requireUser } from "./lib";
import {
  cardDirectionsFor,
  factFieldsValidator,
  parseFactFields,
  type CardDirection,
  type FactFieldsInput,
} from "./review/fact";
import { newSchedule } from "./review/schedule";
import { deleteFactTags, setFactTagNames } from "./tags";

async function parseFields(
  ctx: MutationCtx,
  userId: string,
  input: FactFieldsInput<Id<"documents">>
) {
  const fields = parseFactFields(input);
  if (fields.documentId) {
    const document = await ctx.db.get(fields.documentId);
    if (document?.userId !== userId) {
      throw new Error(ErrorMessage.DocumentNotFound);
    }
  }
  return fields;
}

async function getOwnFact(
  ctx: MutationCtx,
  userId: string,
  id: Id<"facts">
): Promise<Doc<"facts">> {
  const fact = await ctx.db.get(id);
  if (fact?.userId !== userId) throw new Error(ErrorMessage.FactNotFound);
  return fact;
}

async function insertCard(
  ctx: MutationCtx,
  fact: Pick<Doc<"facts">, "_id" | "userId">,
  direction: CardDirection
) {
  await ctx.db.insert("cards", {
    userId: fact.userId,
    factId: fact._id,
    direction,
    paused: false,
    schedule: await newSchedule(Date.now()),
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

async function getCards(ctx: MutationCtx, factId: Id<"facts">) {
  return ctx.db
    .query("cards")
    .withIndex("by_factId", (q) => q.eq("factId", factId))
    .collect();
}

/** Saves a Fact and makes its Cards. Each Card is new and Due at once. */
export const create = mutation({
  args: factFieldsValidator,
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const { tags, ...fields } = await parseFields(ctx, userId, args);
    const factId = await ctx.db.insert("facts", { userId, ...fields });
    await setFactTagNames(ctx, userId, factId, tags);
    for (const direction of cardDirectionsFor(fields.type)) {
      await insertCard(ctx, { _id: factId, userId }, direction);
    }
    return factId;
  },
});

/**
 * Changes a Fact. The Cards keep their schedules.
 * A change of the Fact type adds the new Cards, and deletes the old Cards with their Reviews.
 */
export const update = mutation({
  args: { id: v.id("facts"), ...factFieldsValidator },
  handler: async (ctx, { id, ...args }) => {
    const userId = await requireUser(ctx);
    const fact = await getOwnFact(ctx, userId, id);
    const { tags, ...fields } = await parseFields(ctx, userId, args);
    await ctx.db.replace(id, { userId, ...fields });
    await setFactTagNames(ctx, userId, id, tags);

    const directions = cardDirectionsFor(fields.type);
    const cards = await getCards(ctx, id);
    for (const card of cards) {
      if (!directions.includes(card.direction)) await deleteCard(ctx, card._id);
    }
    for (const direction of directions) {
      if (!cards.some((card) => card.direction === direction)) {
        await insertCard(ctx, fact, direction);
      }
    }
  },
});

/** Deletes a Fact with its Cards, their Reviews, and its Tag links. */
export const remove = mutation({
  args: { id: v.id("facts") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    await getOwnFact(ctx, userId, id);
    for (const card of await getCards(ctx, id)) await deleteCard(ctx, card._id);
    await deleteFactTags(ctx, id);
    await ctx.db.delete(id);
  },
});
