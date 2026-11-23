"use node";

import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";

export type Article = {
  title: string;
  text: string;
};

const BLOCK_TAGS = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "DD",
  "DIV",
  "DL",
  "DT",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "HEADER",
  "HR",
  "LI",
  "MAIN",
  "OL",
  "P",
  "PRE",
  "SECTION",
  "TABLE",
  "TR",
  "UL",
]);

const HEADING_LEVEL: Record<string, number> = {
  H1: 1,
  H2: 2,
  H3: 3,
  H4: 4,
  H5: 5,
  H6: 6,
};

/** The minimum DOM node shape that `htmlToText` reads. */
type TextNode = {
  nodeType: number;
  nodeName: string;
  textContent: string | null;
  childNodes: ArrayLike<TextNode>;
};

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

/**
 * Changes HTML into plain text, with one blank line between blocks.
 * Headings start with "#" marks, so that a later step can find the Sections.
 */
function htmlToText(root: TextNode): string {
  const parts: string[] = [];

  const walk = (node: TextNode) => {
    if (node.nodeType === TEXT_NODE) {
      parts.push((node.textContent ?? "").replace(/\s+/g, " "));
      return;
    }
    if (node.nodeType !== ELEMENT_NODE) return;

    const tag = node.nodeName.toUpperCase();
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT") return;
    if (tag === "BR") {
      parts.push("\n");
      return;
    }
    if (tag === "PRE") {
      parts.push("\n\n", node.textContent ?? "", "\n\n");
      return;
    }

    const level = HEADING_LEVEL[tag];
    if (level) parts.push("\n\n", "#".repeat(level), " ");
    else if (BLOCK_TAGS.has(tag)) parts.push("\n\n");

    for (const child of Array.from(node.childNodes)) walk(child);

    if (level || BLOCK_TAGS.has(tag)) parts.push("\n\n");
  };

  walk(root);

  return parts
    .join("")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Finds the title and the main article text of a web page.
 * It uses Mozilla Readability, the same code as the Firefox reader view.
 * When Readability finds no article, it uses the full text of the body.
 */
export function extractArticle(html: string, pageUrl: string): Article {
  const { document } = parseHTML(html);
  const pageTitle = document.title?.trim() ?? "";

  // Readability changes the DOM, so it gets its own copy.
  const { document: copy } = parseHTML(html);
  // Readability needs `baseURI` to make relative links absolute.
  Object.defineProperty(copy, "baseURI", { value: pageUrl });
  const article = new Readability(copy as unknown as Document).parse();

  if (article?.content) {
    const { document: content } = parseHTML(
      `<!doctype html><html><body>${article.content}</body></html>`
    );
    const text = htmlToText(content.body as unknown as TextNode);
    if (text) {
      return { title: article.title?.trim() || pageTitle || pageUrl, text };
    }
  }

  const text = document.body
    ? htmlToText(document.body as unknown as TextNode)
    : "";
  return { title: pageTitle || pageUrl, text };
}
