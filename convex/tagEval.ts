import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalQuery } from "./_generated/server";
import { getRole, Role } from "./lib";
import { nowMs } from "./lib/time";
import { openRouterKey } from "./library/embed";
import { callTagModel, parseTagSelection, TAG_MODEL_CONFIG } from "./library/selectTags";
import {
  scoreTagSelection,
  summarizeTagEval,
  TAG_EVAL_EDIT_SCAN_LIMIT,
  TAG_EVAL_MAX_CASES,
  type TagEvalScore,
} from "./library/tagEval";
import { UsageKind } from "./library/usage";
import { listUserTags } from "./tags";

/**
 * Lists the Tag eval cases of an admin. A case is the newest manual Tag edit of a Document:
 * the Tags after the edit are the expected Tags. It skips a Document that is gone or has no text.
 */
export const listCases = internalQuery({
  args: { userId: v.string(), limit: v.number() },
  handler: async (ctx, { userId, limit }) => {
    if ((await getRole(ctx, userId)) !== Role.Admin) return [];
    const edits = await ctx.db
      .query("tagEdits")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .order("desc")
      .take(TAG_EVAL_EDIT_SCAN_LIMIT);
    const existingTags = (await listUserTags(ctx, userId)).map((tag) => tag.name);
    const seen = new Set<Id<"documents">>();
    const cases: {
      documentId: Id<"documents">;
      title: string;
      textFileId: Id<"_storage">;
      expected: string[];
      existingTags: string[];
    }[] = [];
    for (const edit of edits) {
      if (cases.length >= limit) break;
      if (seen.has(edit.documentId)) continue;
      seen.add(edit.documentId);
      const document = await ctx.db.get(edit.documentId);
      if (!document?.textFileId) continue;
      cases.push({
        documentId: document._id,
        title: document.title ?? document.url,
        textFileId: document.textFileId,
        expected: edit.after,
        existingTags,
      });
    }
    return cases;
  },
});

/**
 * Each case is one paid LLM call, so `limit` is required and has a hard maximum. See docs/tag-eval.md.
 */
export const run = internalAction({
  args: { userId: v.string(), limit: v.number() },
  handler: async (ctx, { userId, limit }) => {
    if (!Number.isInteger(limit) || limit < 1 || limit > TAG_EVAL_MAX_CASES) {
      throw new Error(`The limit is a whole number from 1 to ${TAG_EVAL_MAX_CASES}.`);
    }
    const cases = await ctx.runQuery(internal.tagEval.listCases, { userId, limit });
    const scores: TagEvalScore[] = [];
    let failedCount = 0;
    for (const evalCase of cases) {
      const started = nowMs();
      const blob = await ctx.storage.get(evalCase.textFileId);
      if (!blob) {
        failedCount += 1;
        continue;
      }
      const { content, usage } = await callTagModel(
        {
          title: evalCase.title,
          text: (await blob.text()).slice(0, TAG_MODEL_CONFIG.maxTextLength),
          existingTags: evalCase.existingTags,
        },
        openRouterKey(),
      );
      await ctx.runMutation(internal.usage.record, {
        userId,
        kind: UsageKind.Tagging,
        documentId: evalCase.documentId,
        model: TAG_MODEL_CONFIG.model,
        tokens: usage.tokens,
        costUsd: usage.costUsd,
        costIsEstimate: usage.costIsEstimate,
        requests: 1,
        embedMs: usage.durationMs,
        totalMs: nowMs() - started,
        chunkCount: 0,
      });
      try {
        scores.push(scoreTagSelection(parseTagSelection(content), evalCase.expected));
      } catch {
        failedCount += 1;
      }
    }
    return summarizeTagEval(scores, failedCount);
  },
});
