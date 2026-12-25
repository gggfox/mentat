import { EPUB_LIMITS, EpubError } from "./limits";
import { attr, childElements, childrenOf, elements, epubTypes, isText, pictureHref, tagOf, type XmlNode } from "./xml";

export type PictureRef = { path: string; alt: string };

export type InlineContext = {
  keptPicture(href: string): string | null;
  pictures: PictureRef[];
  omit?: XmlNode | undefined;
};

const DROPPED = new Set([
  "script",
  "style",
  "head",
  "template",
  "iframe",
  "object",
  "embed",
  "audio",
  "video",
  "form",
  "noscript",
]);

export const BLOCK_TAGS = new Set(
  (
    "address article aside blockquote body center dd details div dl dt figcaption figure footer h1 h2 h3 h4 h5 h6 " +
    "header hr li main nav ol p pre section summary table tbody td tfoot th thead tr ul"
  ).split(" "),
);

const MAX_SHORT_ALT = 20;

export function isDropped(node: XmlNode): boolean {
  return DROPPED.has(tagOf(node));
}

export function inlineText(nodes: readonly XmlNode[], context: InlineContext): string {
  return nodes
    .map((node) => inline(node, context, 0))
    .join("")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

type InlineRule = (node: XmlNode, context: InlineContext, depth: number) => string;

const inner: InlineRule = (node, context, depth) =>
  childrenOf(node)
    .map((child) => inline(child, context, depth + 1))
    .join("");

const code: InlineRule = (node, context, depth) => {
  const text = inner(node, context, depth);
  return text.trim() === "" || text.includes("`") ? text : `\`${text.trim()}\``;
};

const marked =
  (mark: string): InlineRule =>
  (node, context, depth) => {
    const text = inner(node, context, depth).trim();
    return text ? `${mark}${text}` : "";
  };

const picture: InlineRule = (node, context) => {
  const alt = attr(node, "alt").replace(/\s+/g, " ").trim();
  const path = context.keptPicture(pictureHref(node));
  if (path === null) return alt && alt.length <= MAX_SHORT_ALT ? `(${alt})` : "";
  context.pictures.push({ path, alt });
  return "";
};

const RULES = new Map<string, InlineRule>([
  ["br", () => "\n"],
  ["code", code],
  ["kbd", code],
  ["samp", code],
  ["sup", marked("^")],
  ["sub", marked("_")],
  ["img", picture],
  ["image", picture],
  [
    "svg",
    (node, context, depth) => [...elements(node, "image")].map((image) => picture(image, context, depth)).join(""),
  ],
  ["math", (node) => attr(node, "alttext") || mathText(node, 0)],
]);

function inline(node: XmlNode, context: InlineContext, depth: number): string {
  if (depth > EPUB_LIMITS.maxDepth) throw new Error(EpubError.Invalid);
  if (isText(node)) return (node.textContent ?? "").replace(/\s+/g, " ");
  const tag = tagOf(node);
  if (!tag || DROPPED.has(tag) || node === context.omit) return "";
  if (tag === "a" && epubTypes(node).includes("noteref")) return "";
  const rule = RULES.get(tag);
  if (rule) return rule(node, context, depth);
  const text = inner(node, context, depth);
  return BLOCK_TAGS.has(tag) ? ` ${text} ` : text;
}

function mathText(node: XmlNode, depth: number): string {
  if (depth > EPUB_LIMITS.maxDepth) throw new Error(EpubError.Invalid);
  if (isText(node)) return (node.textContent ?? "").replace(/\s+/g, " ").trim();
  const tag = tagOf(node);
  if (!tag || tag === "annotation" || tag === "annotation-xml") return "";
  const parts = childrenOf(node)
    .map((child) => mathText(child, depth + 1))
    .filter(Boolean);
  const [a = "", b = "", c = ""] = parts;
  if (tag === "mfrac") return `(${a})/(${b})`;
  if (tag === "msup" || tag === "mover") return `${a}^${group(b)}`;
  if (tag === "msub" || tag === "munder") return `${a}_${group(b)}`;
  if (tag === "msubsup" || tag === "munderover") return `${a}_${group(b)}^${group(c)}`;
  if (tag === "msqrt") return `sqrt(${parts.join(" ")})`;
  return parts.join(tag === "mtext" ? "" : " ");
}

function group(text: string): string {
  return text.length > 1 ? `(${text})` : text;
}

export function preText(node: XmlNode, context: InlineContext, depth = 0): string {
  if (depth > EPUB_LIMITS.maxDepth) throw new Error(EpubError.Invalid);
  if (isText(node)) return node.textContent ?? "";
  const tag = tagOf(node);
  if (tag === "br") return "\n";
  if (tag === "img" || tag === "image") return picture(node, context, depth);
  if (!tag || DROPPED.has(tag)) return "";
  return childrenOf(node)
    .map((child) => preText(child, context, depth + 1))
    .join("");
}

export function captionNode(figure: XmlNode): XmlNode | undefined {
  for (const node of elements(figure, "figcaption")) return node;
  for (const node of elements(figure, "h1", "h2", "h3", "h4", "h5", "h6")) return node;
  return childElements(figure, "p").at(-1);
}
