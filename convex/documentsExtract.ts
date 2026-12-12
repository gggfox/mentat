"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { DocumentKind } from "./library/document";
import { errorText, extractWebPage, fetchPage, PictureLinkError } from "./library/fetchPage";
import { parseYoutubeLink } from "./library/linkKind";
import { fetchPreview, previewText } from "./library/preview";
import { fetchYoutubeTranscript } from "./library/youtube";
import { enrich, recordError, withWideEvent } from "./wideEvent";

const MAX_TITLE_LENGTH = 500;

/**
 * Gets the web page of a Document, extracts the title and the article text,
 * and puts the text in Convex file storage.
 */
export const extract = internalAction({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) =>
    withWideEvent({ kind: "action", function: "documentsExtract:extract" }, async () => {
      enrich({ document: { id: documentId } });
      const document = await ctx.runQuery(internal.documents.getForExtraction, { documentId });
      if (!document) return enrich({ skipped: "not_pending" });
      enrich({ document: { kind: document.kind } });

      try {
        const article =
          document.kind === DocumentKind.YouTube
            ? await extractYoutube(document.cleanUrl)
            : document.kind === DocumentKind.BlockedLink
              ? await blockedLinkArticle(document.cleanUrl, document.note)
              : extractWebPage(await fetchPage(document.cleanUrl), document.cleanUrl);

        enrich({ document: { text_chars: article.text.length } });
        const textFileId = await ctx.storage.store(new Blob([article.text], { type: "text/plain; charset=utf-8" }));
        await ctx.runMutation(internal.documents.finishExtraction, {
          documentId,
          title: article.title.slice(0, MAX_TITLE_LENGTH),
          textFileId,
        });
      } catch (error) {
        if (error instanceof PictureLinkError) {
          await ctx.runMutation(internal.pictures.switchToPicture, { documentId });
          return;
        }
        recordError(error);
        await ctx.runMutation(internal.documents.failExtraction, {
          documentId,
          error: errorText(error),
        });
      }
    }),
});

async function extractYoutube(link: string): Promise<{ title: string; text: string }> {
  const youtube = parseYoutubeLink(link);
  if (!youtube) throw new Error("The link is not a YouTube video.");
  return await fetchYoutubeTranscript(youtube.videoId);
}

/** The text is the note plus the public preview. A failed preview leaves the note. */
async function blockedLinkArticle(url: string, note: string | undefined) {
  const preview = await fetchPreview(url);
  const text = previewText(note, preview);
  if (!text) throw new Error("The Document has no note and no preview.");
  return { title: preview?.title ?? note?.slice(0, 80) ?? url, text };
}
