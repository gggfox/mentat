"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { DocumentKind } from "./library/document";
import { extractArticle } from "./library/extractArticle";
import { parseYoutubeLink } from "./library/linkKind";
import { isImageContentType } from "./library/picture";
import { fetchPreview, previewText } from "./library/preview";
import { fetchYoutubeTranscript } from "./library/youtube";
import { enrich, recordError, withWideEvent } from "./wideEvent";

const FETCH_TIMEOUT_MS = 20_000;
/** A larger page is not an article. The limit also protects the action memory. */
const MAX_PAGE_BYTES = 10 * 1024 * 1024;
const MAX_TITLE_LENGTH = 500;

const HTML_CONTENT_TYPES = ["text/html", "application/xhtml+xml"];

/**
 * Gets the web page of a Document, extracts the title and the article text,
 * and puts the text in Convex file storage.
 */
export const extract = internalAction({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) =>
    withWideEvent({ kind: "action", function: "documentsExtract:extract" }, async () => {
      enrich({ document: { id: documentId } });
      const document = await ctx.runQuery(
        internal.documents.getForExtraction,
        { documentId }
      );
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
        const textFileId = await ctx.storage.store(
          new Blob([article.text], { type: "text/plain; charset=utf-8" })
        );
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

class PictureLinkError extends Error {}

async function extractYoutube(
  link: string
): Promise<{ title: string; text: string }> {
  const youtube = parseYoutubeLink(link);
  if (!youtube) throw new Error("The link is not a YouTube video.");
  return await fetchYoutubeTranscript(youtube.videoId);
}

function extractWebPage(html: string, url: string) {
  const article = extractArticle(html, url);
  if (!article.text) throw new Error("The page has no text.");
  return article;
}

/** The text is the note plus the public preview. A failed preview leaves the note. */
async function blockedLinkArticle(url: string, note: string | undefined) {
  const preview = await fetchPreview(url);
  const text = previewText(note, preview);
  if (!text) throw new Error("The Document has no note and no preview.");
  return { title: preview?.title ?? note?.slice(0, 80) ?? url, text };
}

async function fetchPage(url: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; MentatLibrary/1.0)",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new Error(
        `The site did not answer in ${FETCH_TIMEOUT_MS / 1000} seconds.`
      );
    }
    throw new Error(`The app could not connect to the site: ${errorText(error)}`);
  }

  if (!response.ok) {
    throw new Error(
      `The site sent HTTP status ${response.status} ${response.statusText}.`.trim()
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (isImageContentType(contentType)) throw new PictureLinkError();
  if (!HTML_CONTENT_TYPES.some((type) => contentType.includes(type))) {
    throw new Error(
      `The link is not a web page. Its content type is "${contentType || "unknown"}".`
    );
  }

  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > MAX_PAGE_BYTES) throw new Error("The page is too large.");

  const html = await response.text();
  if (html.length > MAX_PAGE_BYTES) throw new Error("The page is too large.");
  return html;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
