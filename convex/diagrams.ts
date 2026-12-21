import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import { registerEditorFile } from "./editorFiles";
import { ErrorMessage } from "./lib";
import { DocumentKind, DocumentStatus } from "./library/document";
import { appendDiagram, diagramMarkdown, type DiagramLink, findDiagrams, replaceDiagram } from "./library/diagramLinks";
import { DIAGRAM_LIMITS, DiagramError } from "./library/diagramScene";
import { MAX_WRITTEN_LENGTH } from "./library/written";
import { FactType, MAX_FIELD_LENGTH } from "./review/fact";

export const DiagramField = {
  Front: "front",
  Back: "back",
  Explanation: "explanation",
  Body: "body",
} as const;

export type DiagramField = (typeof DiagramField)[keyof typeof DiagramField];

const targetArgs = {
  userId: v.string(),
  factId: v.optional(v.string()),
  documentId: v.optional(v.string()),
  field: v.optional(v.string()),
};

type TargetArgs = { factId?: string; documentId?: string; field?: string };

type Target =
  | { kind: "fact"; fact: Doc<"facts">; id: Id<"facts"> }
  | { kind: "document"; document: Doc<"documents">; id: Id<"documents"> };

async function loadTarget(ctx: QueryCtx, userId: string, args: TargetArgs): Promise<Target> {
  if ((args.factId === undefined) === (args.documentId === undefined)) throw new Error(DiagramError.NoTarget);
  if (args.factId !== undefined) {
    const id = ctx.db.normalizeId("facts", args.factId);
    const fact = id ? await ctx.db.get(id) : null;
    if (!id || fact?.userId !== userId) throw new Error(ErrorMessage.FactNotFound);
    return { kind: "fact", fact, id };
  }
  const id = ctx.db.normalizeId("documents", args.documentId ?? "");
  const document = id ? await ctx.db.get(id) : null;
  if (!id || document?.userId !== userId) throw new Error(ErrorMessage.DocumentNotFound);
  if (document.kind !== DocumentKind.Written) throw new Error(DiagramError.NotWritten);
  return { kind: "document", document, id };
}

type FieldText = { field: DiagramField; text: string };

function fieldTexts(target: Target): FieldText[] {
  if (target.kind === "document") return [{ field: DiagramField.Body, text: target.document.body ?? "" }];
  const { fact } = target;
  return [
    { field: DiagramField.Front, text: fact.front },
    { field: DiagramField.Back, text: fact.back },
    { field: DiagramField.Explanation, text: fact.explanation ?? "" },
  ];
}

function defaultField(target: Target): DiagramField {
  if (target.kind === "document") return DiagramField.Body;
  return target.fact.type === FactType.MultipleChoice ? DiagramField.Explanation : DiagramField.Back;
}

function chosenField(target: Target, field: string | undefined): DiagramField {
  if (field === undefined) return defaultField(target);
  const allowed = fieldTexts(target).find((item) => item.field === field);
  if (!allowed)
    throw new Error(
      `The field must be ${fieldTexts(target)
        .map((item) => item.field)
        .join(", ")}`,
    );
  return allowed.field;
}

export const listForUser = internalQuery({
  args: targetArgs,
  handler: async (ctx, { userId, ...args }) => {
    const target = await loadTarget(ctx, userId, args);
    const diagrams = fieldTexts(target).flatMap(({ field, text }) =>
      findDiagrams(text).map((link) => ({ storageId: link.storageId, alt: link.alt, field })),
    );
    return diagrams.slice(0, DIAGRAM_LIMITS.maxListedDiagrams);
  },
});

export const readInfoForUser = internalQuery({
  args: { ...targetArgs, storageId: v.string() },
  handler: async (ctx, { userId, storageId, ...args }) => {
    const id = ctx.db.system.normalizeId("_storage", storageId);
    const file = id
      ? await ctx.db
          .query("editorFiles")
          .withIndex("by_storageId", (q) => q.eq("storageId", id))
          .unique()
      : null;
    if (!id || file?.userId !== userId) throw new Error(DiagramError.NotYourDiagram);
    const hasTarget = args.factId !== undefined || args.documentId !== undefined;
    const alt = hasTarget
      ? (fieldTexts(await loadTarget(ctx, userId, args))
          .flatMap(({ text }) => findDiagrams(text))
          .find((link) => link.storageId === storageId)?.alt ?? null)
      : null;
    return { storageId: id, size: file.size, alt };
  },
});

export const checkTargetForUser = internalQuery({
  args: { ...targetArgs, replaceStorageId: v.optional(v.string()) },
  handler: async (ctx, { userId, replaceStorageId, ...args }) => {
    const target = await loadTarget(ctx, userId, args);
    chosenField(target, args.field);
    if (replaceStorageId === undefined) return null;
    const old = findOld(target, replaceStorageId);
    if (!old) throw new Error(DiagramError.NotLinked);
    return null;
  },
});

function findOld(target: Target, storageId: string): { field: DiagramField; link: DiagramLink } | null {
  for (const { field, text } of fieldTexts(target)) {
    const link = findDiagrams(text).find((item) => item.storageId === storageId);
    if (link) return { field, link };
  }
  return null;
}

async function writeField(ctx: MutationCtx, target: Target, field: DiagramField, text: string) {
  if (target.kind === "document") {
    await ctx.db.patch(target.id, { body: text, status: DocumentStatus.Pending, error: undefined });
    await ctx.scheduler.runAfter(0, internal.written.storeText, { documentId: target.id });
    return;
  }
  if (field === DiagramField.Front) await ctx.db.patch(target.id, { front: text });
  else if (field === DiagramField.Explanation) await ctx.db.patch(target.id, { explanation: text });
  else await ctx.db.patch(target.id, { back: text });
}

function maxLength(target: Target): number {
  return target.kind === "document" ? MAX_WRITTEN_LENGTH : MAX_FIELD_LENGTH;
}

export const attachForUser = internalMutation({
  args: {
    ...targetArgs,
    storageId: v.id("_storage"),
    alt: v.string(),
    replaceStorageId: v.optional(v.string()),
  },
  handler: async (ctx, { userId, storageId, alt, replaceStorageId, ...args }) => {
    const target = await loadTarget(ctx, userId, args);
    const file = await registerEditorFile(ctx, userId, storageId);
    if (file.rejected) return file;
    const link = diagramMarkdown(alt, file.src);
    const old = replaceStorageId === undefined ? null : findOld(target, replaceStorageId);
    if (replaceStorageId !== undefined && !old) throw new Error(DiagramError.NotLinked);
    const field = old?.field ?? chosenField(target, args.field);
    const current = fieldTexts(target).find((item) => item.field === field)?.text ?? "";
    const text = old ? replaceDiagram(current, old.link, link) : appendDiagram(current, link);
    if (text.length > maxLength(target)) throw new Error(DiagramError.TextTooLong);
    await writeField(ctx, target, field, text);
    return { rejected: false as const, storageId, field, link };
  },
});
