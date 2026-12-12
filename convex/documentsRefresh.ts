"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { hashText } from "./library/contentHash";
import { errorText, extractWebPage, fetchPage } from "./library/fetchPage";
import { enrich, recordError, withWideEvent } from "./wideEvent";
import { nowMs } from "./lib/time";

const MAX_TITLE_LENGTH = 500;

/**
 * Gets the web page of a ready Document again.
 * It replaces the text and starts the indexing only when the hash of the text changed.
 * A failed fetch keeps the old text and the old Chunks.
 */
export const refresh = internalAction({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) =>
    withWideEvent({ kind: "action", function: "documentsRefresh:refresh" }, async () => {
      enrich({ document: { id: documentId } });
      const document = await ctx.runQuery(internal.documents.getForRefresh, { documentId });
      if (!document) return enrich({ skipped: "not_refreshable", refresh: { outcome: "skipped", fetch_ms: 0 } });

      const started = nowMs();
      try {
        const article = extractWebPage(await fetchPage(document.cleanUrl), document.cleanUrl);
        const fetchMs = nowMs() - started;
        enrich({ document: { text_chars: article.text.length } });

        const stored = await ctx.storage.get(document.textFileId);
        if (stored && (await hashText(await stored.text())) === (await hashText(article.text))) {
          return enrich({ refresh: { outcome: "unchanged", fetch_ms: fetchMs } });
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
      }
    }),
});
