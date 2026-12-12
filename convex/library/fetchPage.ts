import { extractArticle } from "./extractArticle";
import { isImageContentType } from "./picture";

export const FETCH_TIMEOUT_MS = 20_000;
/** A larger page is not an article. The limit also protects the action memory. */
export const MAX_PAGE_BYTES = 10 * 1024 * 1024;

const HTML_CONTENT_TYPES = ["text/html", "application/xhtml+xml"];

export class PictureLinkError extends Error {}

export type FetchLimits = { timeoutMs: number; maxBytes: number };

export const DEFAULT_FETCH_LIMITS: FetchLimits = { timeoutMs: FETCH_TIMEOUT_MS, maxBytes: MAX_PAGE_BYTES };

export function extractWebPage(html: string, url: string) {
  const article = extractArticle(html, url);
  if (!article.text) throw new Error("The page has no text.");
  return article;
}

export async function fetchPage(url: string, limits: FetchLimits = DEFAULT_FETCH_LIMITS): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(limits.timeoutMs),
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; MentatLibrary/1.0)",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new Error(`The site did not answer in ${limits.timeoutMs / 1000} seconds.`);
    }
    throw new Error(`The app could not connect to the site: ${errorText(error)}`);
  }

  if (!response.ok) {
    throw new Error(`The site sent HTTP status ${response.status} ${response.statusText}.`.trim());
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (isImageContentType(contentType)) throw new PictureLinkError();
  if (!HTML_CONTENT_TYPES.some((type) => contentType.includes(type))) {
    throw new Error(`The link is not a web page. Its content type is "${contentType || "unknown"}".`);
  }

  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > limits.maxBytes) throw new Error("The page is too large.");

  const html = await response.text();
  if (html.length > limits.maxBytes) throw new Error("The page is too large.");
  return html;
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
