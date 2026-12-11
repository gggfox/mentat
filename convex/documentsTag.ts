import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { getRole, Role } from "./lib";
import { openRouterKey } from "./library/embed";
import { callTagModel, parseTagSelection, TAG_MODEL_CONFIG } from "./library/selectTags";
import { UsageKind } from "./library/usage";
import { getDocumentTags, listUserTags, setDocumentTagNames } from "./tags";
import { enrich, withWideEvent } from "./wideEvent";
import { nowMs } from "./lib/time";

/**
 * Asks the LLM for the Tags of a Document and saves them on the Document.
 * The LLM reads the Tag list of the user first, so it can use a Tag that exists.
 * With `replace: false`, it keeps the Tags of a Document that has Tags already.
 */
export const select = internalAction({
  args: { documentId: v.id("documents"), replace: v.boolean() },
  handler: async (ctx, { documentId, replace }) =>
    withWideEvent({ kind: "action", function: "documentsTag:select" }, async () => {
      enrich({ document: { id: documentId } });
      const document = await ctx.runQuery(internal.documentsTag.getForTagging, {
        documentId,
      });
      if (!document) return enrich({ skipped: "not_ready_or_not_admin" });
      enrich({ user: { id: document.userId } });
      if (document.hasTags && !replace) return enrich({ skipped: "has_tags" });
      const started = nowMs();

      const blob = await ctx.storage.get(document.textFileId);
      if (!blob) return enrich({ skipped: "text_missing" });
      const { content, usage } = await callTagModel(
        {
          title: document.title,
          text: (await blob.text()).slice(0, TAG_MODEL_CONFIG.maxTextLength),
          existingTags: document.existingTags,
        },
        openRouterKey(),
      );
      await ctx.runMutation(internal.usage.record, {
        userId: document.userId,
        kind: UsageKind.Tagging,
        documentId,
        model: TAG_MODEL_CONFIG.model,
        tokens: usage.tokens,
        costUsd: usage.costUsd,
        costIsEstimate: usage.costIsEstimate,
        requests: 1,
        embedMs: usage.durationMs,
        totalMs: nowMs() - started,
        chunkCount: 0,
      });

      const tags = parseTagSelection(content);
      enrich({ document: { tag_count: tags.length } });
      await ctx.runMutation(internal.documentsTag.applyTags, {
        documentId,
        tags,
        replace,
      });
    }),
});

/**
 * Gets what the Tag selection needs. It returns null when the Document has no text yet,
 * or when the owner is not an admin, because the LLM call costs money.
 */
export const getForTagging = internalQuery({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await ctx.db.get(documentId);
    if (!document?.textFileId) return null;
    if ((await getRole(ctx, document.userId)) !== Role.Admin) return null;
    const [tags, existing] = await Promise.all([getDocumentTags(ctx, documentId), listUserTags(ctx, document.userId)]);
    return {
      userId: document.userId,
      title: document.title ?? document.url,
      textFileId: document.textFileId,
      hasTags: tags.length > 0,
      existingTags: existing.map((tag) => tag.name),
    };
  },
});

/** Saves the Tags that the LLM selected. It does nothing when the Document is gone. */
export const applyTags = internalMutation({
  args: {
    documentId: v.id("documents"),
    tags: v.array(v.string()),
    replace: v.boolean(),
  },
  handler: async (ctx, { documentId, tags, replace }) => {
    const document = await ctx.db.get(documentId);
    if (!document) return;
    if (!replace && (await getDocumentTags(ctx, documentId)).length > 0) return;
    await setDocumentTagNames(ctx, document.userId, documentId, tags);
  },
});
