"use node";

import { parseHTML } from "linkedom";
import { blockedPlatform } from "./linkKind";

export type Preview = {
  title?: string;
  description?: string;
  image?: string;
};

export const PREVIEW_TIMEOUT_MS = 10_000;
/** The Open Graph tags are in the head, so the app reads only the start of the page. */
export const PREVIEW_MAX_BYTES = 512 * 1024;
const MAX_FIELD_LENGTH = 1000;

/** Reads the Open Graph title, description, and picture from HTML. */
export function parsePreview(html: string, baseUrl: string): Preview {
  const { document } = parseHTML(html);
  const meta = (name: string): string | undefined => {
    const element = document.querySelector(
      `meta[property="${name}"], meta[name="${name}"]`
    );
    const content = element?.getAttribute("content")?.replaceAll(/\s+/g, " ").trim();
    return content ? content.slice(0, MAX_FIELD_LENGTH) : undefined;
  };
  const title =
    meta("og:title") ??
    document.querySelector("title")?.textContent?.replaceAll(/\s+/g, " ").trim().slice(0, MAX_FIELD_LENGTH) ??
    undefined;
  return {
    title: title || undefined,
    description: meta("og:description") ?? meta("description"),
    image: absoluteHttpUrl(meta("og:image"), baseUrl),
  };
}

function absoluteHttpUrl(link: string | undefined, baseUrl: string) {
  if (!link) return undefined;
  try {
    const url = new URL(link, baseUrl);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Gets the public preview of a link on a blocked platform.
 * It returns null when the platform refuses, the answer is not HTML,
 * the redirect leaves the platform, or the request fails.
 */
export async function fetchPreview(link: string): Promise<Preview | null> {
  try {
    const response = await fetch(link, {
      redirect: "follow",
      signal: AbortSignal.timeout(PREVIEW_TIMEOUT_MS),
      headers: {
        "User-Agent": "facebookexternalhit/1.1",
        Accept: "text/html,application/xhtml+xml;q=0.9",
      },
    });
    if (!response.ok) return null;
    if (!blockedPlatform(response.url || link)) return null;
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("html")) return null;
    const html = await readLimited(response, PREVIEW_MAX_BYTES);
    const preview = parsePreview(html, response.url || link);
    return preview.title || preview.description || preview.image
      ? preview
      : null;
  } catch {
    return null;
  }
}

async function readLimited(response: Response, maxBytes: number) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  while (bytes < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel().catch(() => undefined);
  return text;
}

/** Builds the text of a Document from the note of the user and the preview data. */
export function previewText(note: string | undefined, preview: Preview | null) {
  const parts: string[] = [];
  if (note) parts.push(note);
  if (preview?.title) parts.push(`Title: ${preview.title}`);
  if (preview?.description) parts.push(`Description: ${preview.description}`);
  if (preview?.image) parts.push(`Picture: ${preview.image}`);
  return parts.join("\n\n");
}
