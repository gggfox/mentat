import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { createFact, updateFact } from "./facts";
import { requireUser } from "./lib";
import { tagKey } from "./library/tag";
import { CardDirection, FactType, parseFactFields } from "./review/fact";
import {
  fileFactValidator,
  ImportStatus,
  FACT_ID_PATTERN,
  IMPORT_BATCH_SIZE,
  MAX_FILE_FACTS,
  MAX_ID_LENGTH,
  sameFileFact,
  type FileFact,
  type FileSchedule,
} from "./review/factFile";
import { getFactTagNames } from "./tags";

export const FactFileError = {
  TooManyFacts: `A file has at most ${MAX_FILE_FACTS} Facts`,
  BadId: `The id must have 1 to ${MAX_ID_LENGTH} letters, digits, or . _ : -`,
  TooManyInBatch: `An import call has at most ${IMPORT_BATCH_SIZE} Facts`,
} as const;

async function getFileSchedule(ctx: QueryCtx, factId: Doc<"facts">["_id"]): Promise<FileSchedule> {
  const cards = await ctx.db
    .query("cards")
    .withIndex("by_factId", (q) => q.eq("factId", factId))
    .take(2);
  const front = cards.find((card) => card.direction === CardDirection.FrontToBack && card.clozeIndex === undefined);
  const back = cards.find((card) => card.direction === CardDirection.BackToFront);
  return {
    ...(front ? { frontToBack: front.schedule } : {}),
    ...(back ? { backToFront: back.schedule } : {}),
  };
}

async function toFileFact(ctx: QueryCtx, fact: Doc<"facts">, withSchedule: boolean): Promise<FileFact> {
  const multipleChoice = fact.type === FactType.MultipleChoice;
  return {
    id: fact.importId ?? fact._id,
    type: fact.type,
    tags: await getFactTagNames(ctx, fact._id),
    front: fact.front,
    ...(multipleChoice ? {} : { back: fact.back }),
    ...(fact.choices === undefined ? {} : { choices: fact.choices }),
    ...(fact.answerIndex === undefined ? {} : { answerIndex: fact.answerIndex }),
    ...(fact.explanation === undefined ? {} : { explanation: fact.explanation }),
    ...(fact.source === undefined ? {} : { source: fact.source }),
    ...(withSchedule ? { schedule: await getFileSchedule(ctx, fact._id) } : {}),
  };
}

function assertFileIds(facts: readonly FileFact[]): void {
  for (const { id } of facts) {
    if (id.length > MAX_ID_LENGTH || !FACT_ID_PATTERN.test(id)) throw new Error(FactFileError.BadId);
  }
}

async function findFact(ctx: QueryCtx, userId: string, id: string): Promise<Doc<"facts"> | null> {
  const byImportId = await ctx.db
    .query("facts")
    .withIndex("by_userId_and_importId", (q) => q.eq("userId", userId).eq("importId", id))
    .first();
  if (byImportId) return byImportId;
  const factId = ctx.db.normalizeId("facts", id);
  const fact = factId ? await ctx.db.get(factId) : null;
  return fact?.userId === userId ? fact : null;
}

async function exportCandidates(ctx: QueryCtx, userId: string, tag: string | undefined, limit: number) {
  if (tag === undefined) {
    return await ctx.db
      .query("facts")
      .withIndex("by_userId_and_archivedAt", (q) => q.eq("userId", userId).eq("archivedAt", undefined))
      .take(limit);
  }
  const tagDoc = await ctx.db
    .query("tags")
    .withIndex("by_userId_and_key", (q) => q.eq("userId", userId).eq("key", tagKey(tag)))
    .unique();
  if (!tagDoc) return [];
  const links = await ctx.db
    .query("factTags")
    .withIndex("by_tagId", (q) => q.eq("tagId", tagDoc._id))
    .take(limit);
  const facts: Doc<"facts">[] = [];
  for (const link of links) {
    const fact = await ctx.db.get(link.factId);
    if (fact?.userId === userId && fact.archivedAt === undefined) facts.push(fact);
  }
  return facts;
}

export const exportFacts = query({
  args: { tag: v.optional(v.string()), withSchedule: v.boolean() },
  handler: async (ctx, { tag, withSchedule }) => {
    const userId = await requireUser(ctx);
    const found = await exportCandidates(ctx, userId, tag?.trim(), MAX_FILE_FACTS + 1);
    const facts: FileFact[] = [];
    for (const fact of found.slice(0, MAX_FILE_FACTS)) facts.push(await toFileFact(ctx, fact, withSchedule));
    return { facts, truncated: found.length > MAX_FILE_FACTS };
  },
});

async function importStatus(ctx: QueryCtx, userId: string, incoming: FileFact): Promise<ImportStatus> {
  const existing = await findFact(ctx, userId, incoming.id);
  if (!existing) return ImportStatus.New;
  const current = await toFileFact(ctx, existing, incoming.schedule !== undefined);
  return sameFileFact(current, incoming) ? ImportStatus.Unchanged : ImportStatus.Changed;
}

export const previewImport = query({
  args: { facts: v.array(fileFactValidator) },
  handler: async (ctx, { facts }) => {
    const userId = await requireUser(ctx);
    if (facts.length > MAX_FILE_FACTS) throw new Error(FactFileError.TooManyFacts);
    assertFileIds(facts);
    const statuses: { id: string; status: ImportStatus }[] = [];
    for (const fact of facts) statuses.push({ id: fact.id, status: await importStatus(ctx, userId, fact) });
    return statuses;
  },
});

async function applySchedule(ctx: MutationCtx, factId: Doc<"facts">["_id"], schedule: FileSchedule | undefined) {
  if (!schedule) return;
  const cards = await ctx.db
    .query("cards")
    .withIndex("by_factId", (q) => q.eq("factId", factId))
    .take(2);
  for (const card of cards) {
    if (card.clozeIndex !== undefined) continue;
    const next = card.direction === CardDirection.FrontToBack ? schedule.frontToBack : schedule.backToFront;
    if (next) await ctx.db.patch(card._id, { schedule: next });
  }
}

async function importOne(ctx: MutationCtx, userId: string, incoming: FileFact): Promise<ImportStatus> {
  const existing = await findFact(ctx, userId, incoming.id);
  const input = {
    type: incoming.type,
    front: incoming.front,
    back: incoming.back,
    tags: incoming.tags,
    choices: incoming.choices,
    answerIndex: incoming.answerIndex,
    explanation: incoming.explanation,
    source: incoming.source ?? existing?.source,
  };
  if (!existing) {
    const factId = await createFact(ctx, userId, input);
    await ctx.db.patch(factId, { importId: incoming.id });
    await applySchedule(ctx, factId, incoming.schedule);
    return ImportStatus.New;
  }
  const current = await toFileFact(ctx, existing, incoming.schedule !== undefined);
  if (sameFileFact(current, incoming)) return ImportStatus.Unchanged;
  await updateFact(ctx, userId, existing._id, {
    ...input,
    documentId: existing.documentId,
    quote: existing.quote,
  });
  await applySchedule(ctx, existing._id, incoming.schedule);
  return ImportStatus.Changed;
}

export const importFacts = mutation({
  args: { facts: v.array(fileFactValidator) },
  handler: async (ctx, { facts }) => {
    const userId = await requireUser(ctx);
    if (facts.length > IMPORT_BATCH_SIZE) throw new Error(FactFileError.TooManyInBatch);
    assertFileIds(facts);
    for (const fact of facts) parseFactFields(fact);
    const counts = { created: 0, updated: 0, unchanged: 0 };
    for (const fact of facts) {
      const status = await importOne(ctx, userId, fact);
      if (status === ImportStatus.New) counts.created += 1;
      else if (status === ImportStatus.Changed) counts.updated += 1;
      else counts.unchanged += 1;
    }
    return counts;
  },
});
