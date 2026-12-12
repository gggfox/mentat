import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { openRouterKey } from "./library/embed";
import {
  callVisionModel,
  isAllowedImageType,
  mediaType,
  PICTURE_CONFIG,
  parsePictureDescription,
  pictureText,
} from "./library/picture";
import { UsageKind } from "./library/usage";
import { nowMs } from "./lib/time";

/**
 * Gets the original picture, asks the vision model for a description and the visible text,
 * and puts the text in Convex file storage. Then the normal indexing and Tag selection start.
 */
export const describe = internalAction({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const document = await ctx.runQuery(internal.pictures.getForDescription, {
      documentId,
    });
    if (!document) return;
    const started = nowMs();

    try {
      let image: { bytes: Uint8Array; contentType: string };
      if (document.imageFileId) {
        const blob = await ctx.storage.get(document.imageFileId);
        if (!blob) throw new Error("The original picture is missing.");
        image = {
          bytes: new Uint8Array(await blob.arrayBuffer()),
          contentType: blob.type,
        };
      } else {
        image = await fetchPicture(document.cleanUrl);
        const imageFileId = await ctx.storage.store(new Blob([image.bytes as BlobPart], { type: image.contentType }));
        await ctx.runMutation(internal.pictures.setOriginal, { documentId, imageFileId });
      }

      const { content, usage } = await callVisionModel(image, openRouterKey());
      await ctx.runMutation(internal.usage.record, {
        userId: document.userId,
        kind: UsageKind.Vision,
        documentId,
        model: PICTURE_CONFIG.model,
        tokens: usage.tokens,
        costUsd: usage.costUsd,
        costIsEstimate: usage.costIsEstimate,
        requests: 1,
        embedMs: usage.durationMs,
        totalMs: nowMs() - started,
        chunkCount: 0,
      });

      const description = parsePictureDescription(content);
      const textFileId = await ctx.storage.store(
        new Blob([pictureText(description)], { type: "text/plain; charset=utf-8" }),
      );
      const diagramFileId = description.mermaid
        ? await ctx.storage.store(new Blob([description.mermaid], { type: "text/plain; charset=utf-8" }))
        : undefined;
      await ctx.runMutation(internal.documents.finishExtraction, {
        documentId,
        title: description.title || "Picture",
        textFileId,
        ...(diagramFileId ? { diagramFileId } : {}),
      });
    } catch (error) {
      await ctx.runMutation(internal.documents.failExtraction, {
        documentId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
});

async function fetchPicture(url: string): Promise<{ bytes: Uint8Array; contentType: string }> {
  let response: Response;
  try {
    response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(PICTURE_CONFIG.fetchTimeoutMs),
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; MentatLibrary/1.0)",
        Accept: "image/*",
      },
    });
  } catch (error) {
    throw new Error(`The app could not get the picture: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!response.ok) {
    throw new Error(`The site sent HTTP status ${response.status}.`);
  }
  const contentType = mediaType(response.headers.get("content-type") ?? "");
  if (!isAllowedImageType(contentType)) {
    throw new Error(`The picture type "${contentType || "unknown"}" is not allowed.`);
  }
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > PICTURE_CONFIG.maxImageBytes) throw new Error("The picture is too large.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > PICTURE_CONFIG.maxImageBytes) throw new Error("The picture is too large.");
  return { bytes, contentType };
}
