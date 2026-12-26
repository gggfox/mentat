import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalQuery, type QueryCtx } from "./_generated/server";
import { EPUB_LIMITS } from "./library/epub/limits";
import { sectionLocation } from "./library/sectionPath";

export const MAX_SECTION_ROWS = 200;
const MAX_LEVEL = 3;

export async function sectionPath(ctx: QueryCtx, section: Doc<"sections">): Promise<string[]> {
  const path = [section.heading];
  let parentId = section.parentId;
  while (parentId && path.length < MAX_LEVEL) {
    const parent = await ctx.db.get(parentId);
    if (!parent) break;
    path.unshift(parent.heading);
    parentId = parent.parentId;
  }
  return path;
}

export async function listSections(
  ctx: QueryCtx,
  documentId: Id<"documents">,
  parentId?: Id<"sections">,
  afterOrder = -1,
) {
  const found = await ctx.db
    .query("sections")
    .withIndex("by_documentId_and_parentId_and_order", (q) =>
      q.eq("documentId", documentId).eq("parentId", parentId).gt("order", afterOrder),
    )
    .take(MAX_SECTION_ROWS + 1);
  const sections = await Promise.all(
    found.slice(0, MAX_SECTION_ROWS).map(async (section) => ({
      id: section._id,
      heading: section.heading,
      level: section.level ?? 1,
      order: section.order,
      charCount: section.charCount,
      hasChildren: await hasChildren(ctx, section),
    })),
  );
  return { sections, truncated: found.length > MAX_SECTION_ROWS };
}

async function hasChildren(ctx: QueryCtx, section: Doc<"sections">): Promise<boolean> {
  const child = await ctx.db
    .query("sections")
    .withIndex("by_documentId_and_parentId_and_order", (q) =>
      q.eq("documentId", section.documentId).eq("parentId", section._id),
    )
    .first();
  return child !== null;
}

export const listForUser = internalQuery({
  args: {
    userId: v.string(),
    documentId: v.string(),
    parentId: v.optional(v.string()),
    afterOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const documentId = ctx.db.normalizeId("documents", args.documentId);
    const document = documentId ? await ctx.db.get(documentId) : null;
    if (document?.userId !== args.userId) return null;
    if (args.parentId === undefined) return await listSections(ctx, document._id, undefined, args.afterOrder);
    const parentId = ctx.db.normalizeId("sections", args.parentId);
    const parent = parentId ? await ctx.db.get(parentId) : null;
    if (parent?.documentId !== document._id) return null;
    return await listSections(ctx, document._id, parent._id, args.afterOrder);
  },
});

async function neighbor(ctx: QueryCtx, section: Doc<"sections">, step: 1 | -1): Promise<Id<"sections"> | null> {
  const found = await ctx.db
    .query("sections")
    .withIndex("by_documentId_and_order", (q) =>
      q.eq("documentId", section.documentId).eq("order", section.order + step),
    )
    .first();
  return found?._id ?? null;
}

export const getForUser = internalQuery({
  args: { userId: v.string(), id: v.string() },
  handler: async (ctx, { userId, id }) => {
    const sectionId = ctx.db.normalizeId("sections", id);
    const section = sectionId ? await ctx.db.get(sectionId) : null;
    if (section?.userId !== userId) return null;
    const document = await ctx.db.get(section.documentId);
    if (!document?.textFileId) return null;
    const figures = await ctx.db
      .query("figures")
      .withIndex("by_sectionId_and_order", (q) => q.eq("sectionId", section._id))
      .take(EPUB_LIMITS.maxPictures);
    const path = await sectionPath(ctx, section);
    const { textStart, charCount } = section;
    return {
      info: {
        id: section._id,
        heading: section.heading,
        order: section.order,
        documentId: document._id,
        documentTitle: document.title ?? document.url,
        path,
        location: sectionLocation(path),
        previousId: await neighbor(ctx, section, -1),
        nextId: await neighbor(ctx, section, 1),
        hasChildren: await hasChildren(ctx, section),
        figures: figures.map((figure) => ({ id: figure._id, number: figure.order, caption: figure.caption })),
      },
      textFileId: document.textFileId,
      span: textStart === undefined || charCount === undefined ? null : { textStart, charCount },
    };
  },
});

export const getFigureForUser = internalQuery({
  args: { userId: v.string(), id: v.string() },
  handler: async (ctx, { userId, id }) => {
    const figureId = ctx.db.normalizeId("figures", id);
    const figure = figureId ? await ctx.db.get(figureId) : null;
    if (figure?.userId !== userId || !(await ctx.db.get(figure.documentId))) return null;
    const { _id, documentId, sectionId, caption, order, width, height, fileId } = figure;
    const file = await ctx.db.system.get(fileId);
    if (!file?.contentType) return null;
    return {
      info: { id: _id, documentId, sectionId, number: order, caption, width, height },
      fileId,
      mimeType: file.contentType,
    };
  },
});
