import { BLOCK_TAGS, captionNode, type InlineContext, inlineText, isDropped, type PictureRef, preText } from "./inline";
import { EPUB_LIMITS, EpubError } from "./limits";
import {
  attr,
  childElements,
  childrenOf,
  elements,
  epubTypes,
  isElement,
  isText,
  pictureHref,
  plainText,
  tagOf,
  walkNodes,
  type XmlNode,
} from "./xml";

export type Flow = InlineContext & {
  emit(block: string): void;
  anchor(node: XmlNode, deep: boolean): void;
  heading(level: number, text: string): boolean;
  figure(picture: PictureRef, caption: string): string;
};

const SKIPPED_TYPES = new Set(["index", "toc", "landmarks", "page-list", "loi", "lot"]);
const CAPTION = /^(figure|fig\.?|figura|image|imagen|table|tabla)\s*[\dA-Z]/i;
const MAX_LIST_INDENT = 10;
const MAX_PADDED_CELLS = 30;

export function headingLevel(node: XmlNode): number {
  return Number(/^h([1-6])$/.exec(tagOf(node))?.[1] ?? 0);
}

export function isSkippedBlock(node: XmlNode): boolean {
  return tagOf(node) === "nav" || epubTypes(node).some((type) => SKIPPED_TYPES.has(type));
}

export function isContainer(node: XmlNode): boolean {
  return isElement(node) && !LEAF_RULES.has(tagOf(node)) && isBlock(node);
}

function isBlock(node: XmlNode): boolean {
  if (!isElement(node) || isDropped(node)) return false;
  if (BLOCK_TAGS.has(tagOf(node))) return true;
  for (const inside of walkNodes(node)) if (BLOCK_TAGS.has(tagOf(inside))) return true;
  return false;
}

type BlockRule = (node: XmlNode, flow: Flow, depth: number) => void;

export function renderChildren(parent: XmlNode, flow: Flow, depth = 0): void {
  if (depth > EPUB_LIMITS.maxDepth) throw new Error(EpubError.Invalid);
  const nodes = childrenOf(parent).filter((node) => (isElement(node) && !isDropped(node)) || isText(node));
  let run: XmlNode[] = [];
  const flush = () => {
    if (run.length > 0) paragraph(run, flow);
    run = [];
  };
  let captionAt = -1;
  for (const [i, node] of nodes.entries()) {
    if (i === captionAt) continue;
    const lone = lonePicture(node, flow);
    if (!lone && !isBlock(node)) {
      run.push(node);
      continue;
    }
    flush();
    if (lone) {
      flow.anchor(node, true);
      captionAt = renderLonePicture(lone, nodes, i, flow);
    } else renderBlock(node, flow, depth);
  }
  flush();
}

function renderLonePicture(picture: PictureRef, nodes: readonly XmlNode[], at: number, flow: Flow): number {
  const next = nextElementAt(nodes, at);
  const caption = next < 0 ? "" : pictureCaption(nodes[next]);
  flow.emit(flow.figure(picture, caption));
  return caption ? next : -1;
}

function nextElementAt(nodes: readonly XmlNode[], from: number): number {
  for (let i = from + 1; i < nodes.length; i++) {
    const node = nodes[i];
    if (node && isElement(node)) return i;
    if (node && plainText(node)) return -1;
  }
  return -1;
}

function pictureCaption(node: XmlNode | undefined): string {
  if (!node || !["p", "div", "figcaption"].includes(tagOf(node))) return "";
  const text = plainText(node);
  return text.length <= EPUB_LIMITS.maxCaptionLength && CAPTION.test(text) ? text : "";
}

function lonePicture(node: XmlNode, flow: Flow): PictureRef | undefined {
  if (!isElement(node) || tagOf(node) === "figure") return undefined;
  const found: PictureRef[] = [];
  for (const inside of walkNodes(node)) {
    const hasOther = isText(inside) ? inside.textContent?.trim() : ["figure", "table"].includes(tagOf(inside));
    if (hasOther) return undefined;
    found.push(...keptPictures(inside, flow));
    if (found.length > 1) return undefined;
  }
  return found[0];
}

function keptPictures(node: XmlNode, flow: Flow): PictureRef[] {
  if (tagOf(node) !== "img" && tagOf(node) !== "image") return [];
  const path = flow.keptPicture(pictureHref(node));
  return path === null ? [] : [{ path, alt: attr(node, "alt") }];
}

function renderBlock(node: XmlNode, flow: Flow, depth: number): void {
  if (isSkippedBlock(node)) return;
  const rule = LEAF_RULES.get(tagOf(node));
  flow.anchor(node, rule !== undefined);
  if (rule) rule(node, flow, depth + 1);
  else renderChildren(node, flow, depth + 1);
}

function paragraph(nodes: readonly XmlNode[], flow: Flow): void {
  for (const node of nodes) flow.anchor(node, true);
  const text = inlineText(nodes, flow);
  if (text) flow.emit(text);
  emitFigures(flow, "");
}

function emitFigures(flow: Flow, caption: string): void {
  for (const picture of flow.pictures.splice(0)) flow.emit(flow.figure(picture, caption));
}

function collect(node: XmlNode, flow: Flow, depth: number): string[] {
  const blocks: string[] = [];
  const nested: Flow = {
    ...flow,
    pictures: [],
    emit: (block) => {
      if (block) blocks.push(block);
    },
    anchor: () => undefined,
    heading: () => false,
  };
  renderChildren(node, nested, depth);
  return blocks;
}

const heading: BlockRule = (node, flow) => {
  const text = inlineText([node], flow).replace(/\n/g, " ");
  const level = headingLevel(node);
  if (text && !flow.heading(level, text)) flow.emit(`${"#".repeat(Math.max(4, level))} ${text}`);
  emitFigures(flow, "");
};

const pre: BlockRule = (node, flow) => {
  const text = preText(node, flow).replace(/^\n+|\s+$/g, "");
  const longest = Math.max(2, ...[...text.matchAll(/`{3,}/g)].map((ticks) => ticks[0].length));
  const fence = "`".repeat(Math.min(longest + 1, 100));
  if (text) flow.emit(`${fence}\n${text}\n${fence}`);
  emitFigures(flow, "");
};

const list: BlockRule = (node, flow, depth) => {
  const ordered = tagOf(node) === "ol";
  const first = Number(node.getAttribute?.("start") ?? 1);
  const start = Number.isSafeInteger(first) ? first : 1;
  const lines = childrenOf(node)
    .filter((child) => isElement(child) && !isDropped(child))
    .map((item, index) => {
      const marker = ordered ? `${start + index}. ` : "- ";
      const blocks = tagOf(item) === "li" ? collect(item, flow, depth) : [inlineText([item], flow)];
      return blocks.length > 0
        ? marker + indent(blocks.join("\n"), depth > MAX_LIST_INDENT * 2 ? 0 : marker.length)
        : "";
    })
    .filter(Boolean);
  if (lines.length > 0) flow.emit(lines.join("\n"));
  emitFigures(flow, "");
};

function indent(text: string, width: number): string {
  return text.replace(/\n(?=[^\n])/g, `\n${" ".repeat(width)}`);
}

const quote: BlockRule = (node, flow, depth) => {
  const text = collect(node, flow, depth).join("\n\n");
  if (text) flow.emit(depth > MAX_LIST_INDENT * 2 ? text : `> ${text.replace(/\n/g, "\n> ")}`);
};

const definitions: BlockRule = (node, flow, depth) => {
  for (const child of childrenOf(node)) definitionItem(child, flow, depth);
};

function definitionItem(node: XmlNode, flow: Flow, depth: number): void {
  const tag = tagOf(node);
  if (tag === "dt") {
    const text = inlineText([node], flow);
    if (text) flow.emit(`**${text}**`);
    emitFigures(flow, "");
  } else if (tag === "dd" || tag === "div") {
    for (const block of collect(node, flow, depth)) flow.emit(block);
  }
}

const figure: BlockRule = (node, flow, depth) => {
  if (!hasKeptPicture(node, flow)) {
    for (const block of collect(node, flow, depth)) flow.emit(block);
    return;
  }
  const caption = captionNode(node);
  const captionText = caption ? inlineText([caption], { ...flow, pictures: [] }).replace(/\n/g, " ") : "";
  const rest = inlineText([node], { ...flow, omit: caption });
  emitFigures(flow, captionText);
  if (rest) flow.emit(rest);
};

function hasKeptPicture(node: XmlNode, flow: Flow): boolean {
  for (const image of elements(node, "img", "image")) if (flow.keptPicture(pictureHref(image)) !== null) return true;
  return false;
}

const table: BlockRule = (node, flow, depth) => {
  const caption = childElements(node, "caption")[0];
  const captionText = caption ? inlineText([caption], flow) : "";
  if (captionText) flow.emit(captionText);
  const rows = tableRows(node).map((row) => childElements(row, "td", "th"));
  const width = Math.max(0, ...rows.map((cells) => cells.length));
  if (width === 1) {
    for (const cell of rows.flat()) for (const block of collect(cell, flow, depth)) flow.emit(block);
    return;
  }
  const lines = rows
    .filter((cells) => cells.length > 0)
    .map((cells) => cells.map((cell) => inlineText([cell], flow).replace(/\n/g, " ").replace(/\|/g, "\\|")))
    .map((cells) => [
      ...cells,
      ...new Array<string>(Math.max(0, Math.min(width, MAX_PADDED_CELLS) - cells.length)).fill(""),
    ])
    .map((cells) => `| ${cells.join(" | ")} |`);
  const [header, ...body] = lines;
  if (header) flow.emit([header, `|${" --- |".repeat(Math.min(width, MAX_PADDED_CELLS))}`, ...body].join("\n"));
  emitFigures(flow, "");
};

function tableRows(node: XmlNode): XmlNode[] {
  return childrenOf(node).flatMap((child) => {
    if (tagOf(child) === "tr") return [child];
    return ["thead", "tbody", "tfoot"].includes(tagOf(child)) ? childElements(child, "tr") : [];
  });
}

const LEAF_RULES = new Map<string, BlockRule>([
  ["h1", heading],
  ["h2", heading],
  ["h3", heading],
  ["h4", heading],
  ["h5", heading],
  ["h6", heading],
  ["pre", pre],
  ["ul", list],
  ["ol", list],
  ["dl", definitions],
  ["blockquote", quote],
  ["figure", figure],
  ["table", table],
  ["hr", () => undefined],
  [
    "aside",
    (node, flow, depth) => {
      for (const block of collect(node, flow, depth)) flow.emit(block);
    },
  ],
]);
