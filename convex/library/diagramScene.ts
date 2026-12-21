import { inflateZlib } from "./inflate";

export const DIAGRAM_FORMAT = "excalidraw";

export const DIAGRAM_LIMITS = {
  maxElements: 2_000,
  maxSceneBytes: 500_000,
  maxAltLength: 200,
  maxReadBytes: 2_000_000,
  maxListedDiagrams: 100,
} as const;

export const DiagramError = {
  TooManyElements: `A scene has at most ${DIAGRAM_LIMITS.maxElements} elements`,
  SceneTooLarge: `A scene is larger than ${DIAGRAM_LIMITS.maxSceneBytes / 1000} kB`,
  EmptyScene: "A scene needs at least one element",
  NoScene: "The file has no Excalidraw scene",
  FileMissing: "The diagram file is missing",
  FileTooLarge: "The diagram file is too large to read",
  NotYourDiagram: "Diagram not found",
  NotLinked: "The diagram is not linked in this Fact or Document",
  NoTarget: "Give factId or documentId, and not both",
  NotWritten: "Only a written Document has diagrams",
  TextTooLong: "The text is too long for a diagram link. Shorten the text first",
} as const;

export type SceneElement = { id: string; type: string; x: number; y: number } & Record<string, unknown>;
export type Scene = { elements: SceneElement[] };

type Point = readonly [number, number];

const PADDING = 16;
const DEFAULT_STROKE = "#1e1e1e";
const DEFAULT_FONT_SIZE = 20;
const SCENE_TYPE = "excalidraw";
const PAYLOAD = /<!-- payload-start -->\s*(.+?)\s*<!-- payload-end -->/s;

function text(value: unknown, fallback: string): string {
  return typeof value === "string" && value ? value : fallback;
}

function num(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function points(element: SceneElement): Point[] {
  const list = element["points"];
  if (!Array.isArray(list)) return [];
  return list.flatMap((point): Point[] =>
    Array.isArray(point) && typeof point[0] === "number" && typeof point[1] === "number" ? [[point[0], point[1]]] : [],
  );
}

function fillOf(element: SceneElement): string {
  const background = text(element["backgroundColor"], "transparent");
  return `fill="${escapeXml(background)}" stroke="${escapeXml(text(element["strokeColor"], DEFAULT_STROKE))}" stroke-width="${num(element["strokeWidth"], 1)}"`;
}

function strokeOf(element: SceneElement): string {
  return `fill="none" stroke="${escapeXml(text(element["strokeColor"], DEFAULT_STROKE))}" stroke-width="${num(element["strokeWidth"], 1)}"`;
}

function lineShape(element: SceneElement): string {
  const absolute = points(element).map(([px, py]) => `${element.x + px},${element.y + py}`);
  if (absolute.length < 2) return "";
  const path = `<polyline points="${absolute.join(" ")}" ${strokeOf(element)} stroke-linecap="round" stroke-linejoin="round"/>`;
  const list = points(element);
  const last = list[list.length - 1];
  const before = list[list.length - 2];
  if (element.type !== "arrow" || element["endArrowhead"] === null || !last || !before) return path;
  const angle = Math.atan2(last[1] - before[1], last[0] - before[0]);
  const tip = [element.x + last[0], element.y + last[1]] as const;
  const wing = (turn: number) => `${tip[0] - 14 * Math.cos(angle + turn)},${tip[1] - 14 * Math.sin(angle + turn)}`;
  return `${path}<polyline points="${wing(0.45)} ${tip[0]},${tip[1]} ${wing(-0.45)}" ${strokeOf(element)} stroke-linecap="round" stroke-linejoin="round"/>`;
}

function textShape(element: SceneElement): string {
  const fontSize = num(element["fontSize"], DEFAULT_FONT_SIZE);
  const lines = text(element["text"], "").split("\n");
  const spans = lines
    .map(
      (line, index) => `<tspan x="${element.x}" dy="${index === 0 ? 0 : fontSize * 1.25}">${escapeXml(line)}</tspan>`,
    )
    .join("");
  const fill = escapeXml(text(element["strokeColor"], DEFAULT_STROKE));
  return `<text x="${element.x}" y="${element.y + fontSize}" font-size="${fontSize}" font-family="sans-serif" fill="${fill}">${spans}</text>`;
}

function shapeOf(element: SceneElement): string {
  const { x, y } = element;
  const width = num(element["width"], 0);
  const height = num(element["height"], 0);
  switch (element.type) {
    case "rectangle":
      return `<rect x="${x}" y="${y}" width="${width}" height="${height}" ${fillOf(element)}/>`;
    case "ellipse":
      return `<ellipse cx="${x + width / 2}" cy="${y + height / 2}" rx="${width / 2}" ry="${height / 2}" ${fillOf(element)}/>`;
    case "diamond":
      return `<polygon points="${x + width / 2},${y} ${x + width},${y + height / 2} ${x + width / 2},${y + height} ${x},${y + height / 2}" ${fillOf(element)}/>`;
    case "line":
    case "arrow":
    case "freedraw":
      return lineShape(element);
    case "text":
      return textShape(element);
    default:
      return "";
  }
}

function withRotation(element: SceneElement, shape: string): string {
  const angle = num(element["angle"], 0);
  if (!shape || angle === 0) return shape;
  const cx = element.x + num(element["width"], 0) / 2;
  const cy = element.y + num(element["height"], 0) / 2;
  return `<g transform="rotate(${(angle * 180) / Math.PI} ${cx} ${cy})">${shape}</g>`;
}

function bounds(elements: SceneElement[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const element of elements) {
    const extra = element.type === "text" ? num(element["fontSize"], DEFAULT_FONT_SIZE) : 0;
    const spread = points(element).reduce(
      (box, [px, py]) => ({
        minX: Math.min(box.minX, px),
        minY: Math.min(box.minY, py),
        maxX: Math.max(box.maxX, px),
        maxY: Math.max(box.maxY, py),
      }),
      { minX: 0, minY: 0, maxX: num(element["width"], 0), maxY: num(element["height"], 0) + extra },
    );
    minX = Math.min(minX, element.x + spread.minX);
    minY = Math.min(minY, element.y + spread.minY);
    maxX = Math.max(maxX, element.x + spread.maxX);
    maxY = Math.max(maxY, element.y + spread.maxY);
  }
  return { minX, minY, maxX, maxY };
}

function byteString(value: string): string {
  return Array.from(new TextEncoder().encode(value), (byte) => String.fromCharCode(byte)).join("");
}

function fromByteString(value: string): string {
  return new TextDecoder().decode(Uint8Array.from(value, (char) => char.charCodeAt(0)));
}

function scenePayload(elements: SceneElement[]): string {
  const scene = JSON.stringify({
    type: SCENE_TYPE,
    version: 2,
    source: "mentat-mcp",
    elements,
    appState: { viewBackgroundColor: "#ffffff" },
    files: {},
  });
  const envelope = JSON.stringify({ version: "1", encoding: "bstring", compressed: false, encoded: byteString(scene) });
  return btoa(envelope);
}

export function sceneToSvg(scene: Scene): string {
  const visible = scene.elements.filter((element) => element["isDeleted"] !== true);
  const box = visible.length > 0 ? bounds(visible) : { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  const width = Math.ceil(box.maxX - box.minX + PADDING * 2);
  const height = Math.ceil(box.maxY - box.minY + PADDING * 2);
  const body = visible.map((element) => withRotation(element, shapeOf(element))).join("");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${width}" height="${height}" viewBox="${box.minX - PADDING} ${box.minY - PADDING} ${width} ${height}">`,
    "<!-- svg-source:excalidraw -->",
    `<metadata><!-- payload-type:application/vnd.excalidraw+json --><!-- payload-version:2 --><!-- payload-start -->${scenePayload(scene.elements)}<!-- payload-end --></metadata>`,
    `<rect x="${box.minX - PADDING}" y="${box.minY - PADDING}" width="${width}" height="${height}" fill="#ffffff"/>`,
    body,
    "</svg>",
  ].join("");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isElement(value: unknown): value is SceneElement {
  return (
    isRecord(value) &&
    typeof value["id"] === "string" &&
    typeof value["type"] === "string" &&
    typeof value["x"] === "number" &&
    typeof value["y"] === "number"
  );
}

function decodeEnvelope(envelope: unknown): string {
  if (!isRecord(envelope)) throw new Error(DiagramError.NoScene);
  if (envelope["type"] === SCENE_TYPE) return JSON.stringify(envelope);
  const encoded = envelope["encoded"];
  if (typeof encoded !== "string") throw new Error(DiagramError.NoScene);
  if (envelope["compressed"] !== true) return fromByteString(encoded);
  const bytes = inflateZlib(
    Uint8Array.from(encoded, (char) => char.charCodeAt(0)),
    DIAGRAM_LIMITS.maxReadBytes,
  );
  return new TextDecoder().decode(bytes);
}

export function sceneFromSvg(svg: string): Scene {
  const payload = PAYLOAD.exec(svg)?.[1];
  const isByteString = !/<!-- payload-version:1 -->/.test(svg);
  if (!payload || !svg.includes("payload-type:application/vnd.excalidraw+json")) throw new Error(DiagramError.NoScene);
  try {
    const binary = atob(payload);
    const envelope: unknown = JSON.parse(isByteString ? binary : fromByteString(binary));
    const scene: unknown = JSON.parse(decodeEnvelope(envelope));
    if (!isRecord(scene) || !Array.isArray(scene["elements"])) throw new Error(DiagramError.NoScene);
    return { elements: scene["elements"].filter(isElement) };
  } catch {
    throw new Error(DiagramError.NoScene);
  }
}

export function checkScene(scene: Scene): void {
  if (scene.elements.length === 0) throw new Error(DiagramError.EmptyScene);
  if (scene.elements.length > DIAGRAM_LIMITS.maxElements) throw new Error(DiagramError.TooManyElements);
  if (new TextEncoder().encode(JSON.stringify(scene)).length > DIAGRAM_LIMITS.maxSceneBytes) {
    throw new Error(DiagramError.SceneTooLarge);
  }
}
