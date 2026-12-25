export type XmlNode = {
  readonly nodeType: number;
  readonly nodeName: string;
  readonly textContent: string | null;
  readonly childNodes: ArrayLike<XmlNode>;
  getAttribute?(name: string): string | null;
};

export type ParseXml = (text: string) => XmlNode;

const ELEMENT = 1;
const TEXT = 3;
const CDATA = 4;

const ENTITIES = new Map<string, string>(
  Object.entries({
    nbsp: "\u00a0",
    shy: "",
    ensp: "\u2002",
    emsp: "\u2003",
    thinsp: "\u2009",
    ndash: "\u2013",
    mdash: "\u2014",
    lsquo: "\u2018",
    rsquo: "\u2019",
    sbquo: "\u201a",
    ldquo: "\u201c",
    rdquo: "\u201d",
    bdquo: "\u201e",
    laquo: "\u00ab",
    raquo: "\u00bb",
    hellip: "\u2026",
    bull: "\u2022",
    middot: "\u00b7",
    copy: "\u00a9",
    reg: "\u00ae",
    trade: "\u2122",
    deg: "\u00b0",
    times: "\u00d7",
    divide: "\u00f7",
    plusmn: "\u00b1",
    minus: "\u2212",
    le: "\u2264",
    ge: "\u2265",
    ne: "\u2260",
    rarr: "\u2192",
    larr: "\u2190",
    aacute: "\u00e1",
    eacute: "\u00e9",
    iacute: "\u00ed",
    oacute: "\u00f3",
    uacute: "\u00fa",
    ntilde: "\u00f1",
    uuml: "\u00fc",
    Aacute: "\u00c1",
    Eacute: "\u00c9",
    Iacute: "\u00cd",
    Oacute: "\u00d3",
    Uacute: "\u00da",
    Ntilde: "\u00d1",
    iquest: "\u00bf",
    iexcl: "\u00a1",
  }),
);

export function cleanXml(text: string): string {
  return withoutDoctype(text.replace(/^\ufeff/, "")).replace(
    /&([A-Za-z]+);/g,
    (whole: string, name: string) => ENTITIES.get(name) ?? whole,
  );
}

function withoutDoctype(text: string): string {
  const start = text.search(/<!DOCTYPE/i);
  if (start < 0) return text;
  const bracket = text.indexOf("[", start);
  const close = text.indexOf(">", start);
  if (close < 0) return text.slice(0, start);
  if (bracket < 0 || bracket > close) return text.slice(0, start) + text.slice(close + 1);
  const subsetEnd = text.indexOf("]", bracket);
  const end = subsetEnd < 0 ? -1 : text.indexOf(">", subsetEnd);
  return end < 0 ? text.slice(0, start) : text.slice(0, start) + text.slice(end + 1);
}

export function isElement(node: XmlNode): boolean {
  return node.nodeType === ELEMENT;
}

export function isText(node: XmlNode): boolean {
  return node.nodeType === TEXT || node.nodeType === CDATA;
}

export function tagOf(node: XmlNode): string {
  if (!isElement(node)) return "";
  const name = node.nodeName.toLowerCase();
  return name.slice(name.indexOf(":") + 1);
}

export function attr(node: XmlNode, name: string): string {
  return node.getAttribute?.(name) ?? "";
}

export function childrenOf(node: XmlNode): XmlNode[] {
  return Array.from(node.childNodes);
}

export function* walkNodes(root: XmlNode): Generator<XmlNode> {
  const stack: XmlNode[] = [root];
  for (let node = stack.pop(); node; node = stack.pop()) {
    yield node;
    for (let i = node.childNodes.length - 1; i >= 0; i--) {
      const child = node.childNodes[i];
      if (child) stack.push(child);
    }
  }
}

export function* elements(root: XmlNode, ...tags: string[]): Generator<XmlNode> {
  for (const node of walkNodes(root)) if (tags.includes(tagOf(node))) yield node;
}

export function firstElement(root: XmlNode, tag: string): XmlNode | undefined {
  for (const node of elements(root, tag)) return node;
  return undefined;
}

export function childElements(node: XmlNode, ...tags: string[]): XmlNode[] {
  return childrenOf(node).filter((child) => tags.includes(tagOf(child)));
}

export function plainText(node: XmlNode | undefined): string {
  return (node?.textContent ?? "").replace(/\s+/g, " ").trim();
}

export function epubTypes(node: XmlNode): string[] {
  return `${attr(node, "epub:type")} ${attr(node, "data-type")}`.toLowerCase().split(/\s+/).filter(Boolean);
}

export function pictureHref(node: XmlNode): string {
  return tagOf(node) === "image" ? attr(node, "xlink:href") || attr(node, "href") : attr(node, "src");
}
