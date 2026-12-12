"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { hashText } from "./library/contentHash";
import { errorText, extractWebPage, fetchPage } from "./library/fetchPage";
import { convexEnv } from "./env";
import { enrich, recordError, withWideEvent } from "./wideEvent";
import { nowMs } from "./lib/time";

const MAX_TITLE_LENGTH = 500;

export const refresh = internalAction({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) =>
    withWideEvent({ kind: "action", function: "documentsRefresh:refresh" }, async () => {
      enrich({ document: { id: documentId } });
      const document = await ctx.runQuery(internal.documents.getForRefresh, { documentId });
      if (!document) {
        enrich({ skipped: "not_refreshable", refresh: { outcome: "skipped", fetch_ms: 0 } });
        await ctx.runMutation(internal.documents.markRefreshed, { documentId });
        return;
      }

      const started = nowMs();
      try {
        const article = extractWebPage(await fetchPage(document.cleanUrl), document.cleanUrl);
        const fetchMs = nowMs() - started;
        enrich({ document: { text_chars: article.text.length } });

        const stored = await ctx.storage.get(document.textFileId);
        if (stored && (await hashText(await stored.text())) === (await hashText(article.text))) {
          enrich({ refresh: { outcome: "unchanged", fetch_ms: fetchMs } });
          await ctx.runMutation(internal.documents.markRefreshed, { documentId });
          return;
        }

        const textFileId = await ctx.storage.store(new Blob([article.text], { type: "text/plain; charset=utf-8" }));
        await ctx.runMutation(internal.documents.applyRefresh, {
          documentId,
          oldTextFileId: document.textFileId,
          title: article.title.slice(0, MAX_TITLE_LENGTH),
          textFileId,
        });
        enrich({ refresh: { outcome: "changed", fetch_ms: fetchMs } });
      } catch (error) {
        recordError(new Error(errorText(error)));
        enrich({ refresh: { outcome: "failed", fetch_ms: nowMs() - started } });
        await ctx.runMutation(internal.documents.markRefreshed, { documentId });
      }
    }),
});

export const REFRESH_LIMITS = {
  documentsPerRun: 10,
  minDaysBetween: 7,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

export const refreshDue = internalAction({
  args: {},
  handler: async (ctx) =>
    withWideEvent({ kind: "action", function: "documentsRefresh:refreshDue" }, async () => {
      const enabled = convexEnv("REFRESH_ENABLED").REFRESH_ENABLED === "true";
      const limit = REFRESH_LIMITS.documentsPerRun;
      if (!enabled) return enrich({ refresh_run: { enabled, limit, due_count: 0 } });

      const due = await ctx.runQuery(internal.documents.listDueForRefresh, {
        before: nowMs() - REFRESH_LIMITS.minDaysBetween * DAY_MS,
        limit,
      });
      for (const documentId of due) await ctx.runAction(internal.documentsRefresh.refresh, { documentId });
      enrich({ refresh_run: { enabled, limit, due_count: due.length } });
    }),
});
