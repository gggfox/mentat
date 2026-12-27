import { ConvexError, type Infer, v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, mutation, type MutationCtx, type QueryCtx } from "../_generated/server";
import { requireAdmin } from "../lib";
import {
  type newRecordValidator,
  optionalText,
  type RecordKind,
  recordKindValidator,
  requiredText,
  STUDY_LIMITS,
  StudyError,
} from "./rules";
import { recordView } from "./view";

type NewRecord = Infer<typeof newRecordValidator>;
type RecordChange = { text?: string; evidence?: string; kind?: RecordKind };

async function getOwnRecord(ctx: QueryCtx, userId: string, id: string): Promise<Doc<"learningRecords">> {
  const recordId = ctx.db.normalizeId("learningRecords", id);
  const record = recordId ? await ctx.db.get(recordId) : null;
  if (record?.userId !== userId) throw new ConvexError(StudyError.RecordNotFound);
  return record;
}

async function getSuperseded(ctx: QueryCtx, session: Doc<"studySessions">, id: string) {
  const record = await getOwnRecord(ctx, session.userId, id);
  if (record.documentId !== session.documentId) throw new ConvexError(StudyError.RecordNotFound);
  if (record.supersededBy !== undefined) throw new ConvexError(StudyError.RecordSuperseded);
  return record._id;
}

async function insertRecord(ctx: MutationCtx, session: Doc<"studySessions">, input: NewRecord) {
  const section = session.sections.find((row) => row.sectionId === input.sectionId);
  if (input.sectionId !== undefined && !section) throw new ConvexError(StudyError.SectionNotInSession);
  const evidence = optionalText("evidence", input.evidence);
  const oldId = input.supersedes === undefined ? null : await getSuperseded(ctx, session, input.supersedes);
  const id = await ctx.db.insert("learningRecords", {
    userId: session.userId,
    documentId: session.documentId,
    sessionId: session._id,
    ...(section ? { sectionId: section.sectionId, location: section.location } : {}),
    kind: input.kind,
    text: requiredText("text of a learning record", input.text),
    ...(evidence === undefined ? {} : { evidence }),
  });
  if (oldId) await ctx.db.patch(oldId, { supersededBy: id });
  return id;
}

async function requireRecordRoom(ctx: QueryCtx, { userId, documentId }: Doc<"studySessions">, added: number) {
  const records = await ctx.db
    .query("learningRecords")
    .withIndex("by_userId_and_documentId_and_supersededBy", (q) => q.eq("userId", userId).eq("documentId", documentId))
    .take(STUDY_LIMITS.recordsPerDocument);
  if (records.length + added > STUDY_LIMITS.recordsPerDocument) throw new ConvexError(StudyError.TooManyBookRecords);
}

export async function insertRecords(ctx: MutationCtx, session: Doc<"studySessions">, inputs: readonly NewRecord[]) {
  if (inputs.length > STUDY_LIMITS.recordsPerFinish) throw new ConvexError(StudyError.TooManyRecords);
  if (inputs.length > 0) await requireRecordRoom(ctx, session, inputs.length);
  const ids: Id<"learningRecords">[] = [];
  for (const input of inputs) ids.push(await insertRecord(ctx, session, input));
  const saved = await Promise.all(ids.map((id) => ctx.db.get(id)));
  return saved.flatMap((record) => (record ? [recordView(record)] : []));
}

async function updateRecord(ctx: MutationCtx, userId: string, id: string, change: RecordChange) {
  const record = await getOwnRecord(ctx, userId, id);
  const { text, evidence, kind } = change;
  if (text === undefined && evidence === undefined && kind === undefined) {
    throw new ConvexError(StudyError.NothingToChange);
  }
  await ctx.db.patch(record._id, {
    ...(text === undefined ? {} : { text: requiredText("text of a learning record", text) }),
    ...(evidence === undefined ? {} : { evidence: optionalText("evidence", evidence) }),
    ...(kind === undefined ? {} : { kind }),
  });
  const changed = await getOwnRecord(ctx, userId, id);
  return recordView(changed);
}

async function removeRecord(ctx: MutationCtx, userId: string, id: string) {
  const record = await getOwnRecord(ctx, userId, id);
  const replaced = await ctx.db
    .query("learningRecords")
    .withIndex("by_userId_and_supersededBy", (q) => q.eq("userId", userId).eq("supersededBy", record._id))
    .take(STUDY_LIMITS.recordsPerFinish);
  for (const old of replaced) await ctx.db.patch(old._id, { supersededBy: record.supersededBy });
  await ctx.db.delete(record._id);
  return { id: record._id };
}

const changeFields = {
  text: v.optional(v.string()),
  evidence: v.optional(v.string()),
  kind: v.optional(recordKindValidator),
};

export const updateForUser = internalMutation({
  args: { userId: v.string(), id: v.string(), ...changeFields },
  handler: async (ctx, { userId, id, ...change }) => await updateRecord(ctx, userId, id, change),
});

export const removeForUser = internalMutation({
  args: { userId: v.string(), id: v.string() },
  handler: async (ctx, { userId, id }) => await removeRecord(ctx, userId, id),
});

export const update = mutation({
  args: { id: v.id("learningRecords"), ...changeFields },
  handler: async (ctx, { id, ...change }) => {
    await updateRecord(ctx, await requireAdmin(ctx), id, change);
  },
});

export const remove = mutation({
  args: { id: v.id("learningRecords") },
  handler: async (ctx, { id }) => {
    await removeRecord(ctx, await requireAdmin(ctx), id);
  },
});
