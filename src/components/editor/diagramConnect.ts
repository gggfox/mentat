import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";
import type { ExcalidrawElement, ExcalidrawLinearElement } from "@excalidraw/excalidraw/element/types";

export type Side = "top" | "right" | "bottom" | "left";
export type ConnectKind = "arrow" | "line";
export type Point = { x: number; y: number };
export type Viewport = { scrollX: number; scrollY: number; zoom: number };
export type Shape = Extract<ExcalidrawElement, { type: "rectangle" | "ellipse" | "diamond" | "text" }>;
export type CreateElements = (skeletons: ExcalidrawElementSkeleton[]) => readonly ExcalidrawElement[];

export const SIDES: readonly Side[] = ["top", "right", "bottom", "left"];
export const HANDLE_OFFSET_PX = 52;
export const HANDLE_TOUCH_PX = 44;
export const TAP_DISTANCE_PX = 6;
export const DROP_TOLERANCE_PX = 4;
export const NEW_SHAPE_GAP = 120;
export const BINDING_GAP = 6;

const NORMALS: Record<Side, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

const OPPOSITE: Record<Side, Side> = { top: "bottom", right: "left", bottom: "top", left: "right" };

export function isShape(element: ExcalidrawElement): element is Shape {
  if (element.isDeleted) return false;
  if (element.type === "text") return element.containerId === null;
  return element.type === "rectangle" || element.type === "ellipse" || element.type === "diamond";
}

export function sceneToScreen(point: Point, viewport: Viewport): Point {
  return {
    x: (point.x + viewport.scrollX) * viewport.zoom,
    y: (point.y + viewport.scrollY) * viewport.zoom,
  };
}

export function screenToScene(point: Point, viewport: Viewport): Point {
  return {
    x: point.x / viewport.zoom - viewport.scrollX,
    y: point.y / viewport.zoom - viewport.scrollY,
  };
}

export function centerOf(element: Shape): Point {
  return { x: element.x + element.width / 2, y: element.y + element.height / 2 };
}

function rotateAround(point: Point, center: Point, angle: number): Point {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  return { x: center.x + dx * cos - dy * sin, y: center.y + dx * sin + dy * cos };
}

function rotateVector(vector: Point, angle: number): Point {
  return rotateAround(vector, { x: 0, y: 0 }, angle);
}

export function sideNormal(element: Shape, side: Side): Point {
  return rotateVector(NORMALS[side], element.angle);
}

export function sideAnchor(element: Shape, side: Side): Point {
  const center = centerOf(element);
  const local: Record<Side, Point> = {
    top: { x: center.x, y: element.y },
    right: { x: element.x + element.width, y: center.y },
    bottom: { x: center.x, y: element.y + element.height },
    left: { x: element.x, y: center.y },
  };
  return rotateAround(local[side], center, element.angle);
}

export function bindingPoint(element: Shape, side: Side, gap: number): Point {
  const anchor = sideAnchor(element, side);
  const normal = sideNormal(element, side);
  return { x: anchor.x + normal.x * gap, y: anchor.y + normal.y * gap };
}

export type HandleSpot = { side: Side; x: number; y: number };

export function layoutHandles(input: {
  element: Shape;
  viewport: Viewport;
  bounds: { width: number; height: number };
}): HandleSpot[] {
  const { element, viewport, bounds } = input;
  const margin = HANDLE_TOUCH_PX / 2;
  return SIDES.map((side) => {
    const anchor = sceneToScreen(sideAnchor(element, side), viewport);
    const normal = sideNormal(element, side);
    const x = anchor.x + normal.x * HANDLE_OFFSET_PX;
    const y = anchor.y + normal.y * HANDLE_OFFSET_PX;
    return {
      side,
      x: Math.min(Math.max(x, margin), Math.max(margin, bounds.width - margin)),
      y: Math.min(Math.max(y, margin), Math.max(margin, bounds.height - margin)),
    };
  });
}

export function containsPoint(element: Shape, point: Point, tolerance = 0): boolean {
  const center = centerOf(element);
  const local = rotateAround(point, center, -element.angle);
  const dx = Math.abs(local.x - center.x);
  const dy = Math.abs(local.y - center.y);
  const halfWidth = element.width / 2 + tolerance;
  const halfHeight = element.height / 2 + tolerance;
  if (halfWidth <= 0 || halfHeight <= 0) return false;
  if (element.type === "ellipse") return (dx / halfWidth) ** 2 + (dy / halfHeight) ** 2 <= 1;
  if (element.type === "diamond") return dx / halfWidth + dy / halfHeight <= 1;
  return dx <= halfWidth && dy <= halfHeight;
}

export function findDropTarget(input: {
  elements: readonly ExcalidrawElement[];
  point: Point;
  sourceId: string;
  tolerance: number;
}): Shape | null {
  const { elements, point, sourceId, tolerance } = input;
  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const element = elements[index];
    if (element && element.id !== sourceId && isShape(element) && containsPoint(element, point, tolerance)) {
      return element;
    }
  }
  return null;
}

export function facingSide(element: Shape, towards: Point): Side {
  const center = centerOf(element);
  const local = rotateVector({ x: towards.x - center.x, y: towards.y - center.y }, -element.angle);
  const scaledX = local.x / Math.max(element.width, 1);
  const scaledY = local.y / Math.max(element.height, 1);
  if (Math.abs(scaledX) >= Math.abs(scaledY)) return scaledX >= 0 ? "right" : "left";
  return scaledY >= 0 ? "bottom" : "top";
}

export function oppositeSide(side: Side): Side {
  return OPPOSITE[side];
}

export type Placement = { kind: "tap" } | { kind: "drop"; point: Point };

export type ConnectionRequest = {
  elements: readonly ExcalidrawElement[];
  source: Shape;
  side: Side;
  target: Shape | null;
  placement: Placement;
  kind: ConnectKind;
  create: CreateElements;
};

export type ConnectionResult = {
  elements: ExcalidrawElement[];
  arrowId: string;
  newShapeId: string | null;
};

function styleOf(source: Shape) {
  return {
    strokeColor: source.strokeColor,
    backgroundColor: source.backgroundColor,
    fillStyle: source.fillStyle,
    strokeWidth: source.strokeWidth,
    strokeStyle: source.strokeStyle,
    roughness: source.roughness,
    opacity: source.opacity,
  };
}

function shapeDraft(source: Shape): ExcalidrawElementSkeleton {
  const style = styleOf(source);
  if (source.type === "text") {
    return {
      type: "text",
      x: 0,
      y: 0,
      text: "Text",
      fontSize: source.fontSize,
      fontFamily: source.fontFamily,
      ...style,
    };
  }
  return {
    type: source.type,
    x: 0,
    y: 0,
    width: source.width,
    height: source.height,
    roundness: source.roundness,
    ...style,
  };
}

function placeNewShape(input: { created: Shape; source: Shape; side: Side; placement: Placement }): Shape {
  const { created, source, side, placement } = input;
  if (placement.kind === "drop") {
    return { ...created, x: placement.point.x - created.width / 2, y: placement.point.y - created.height / 2 };
  }
  const normal = sideNormal(source, side);
  const center = centerOf(source);
  const reach =
    (Math.abs(normal.x) * (source.width + created.width) + Math.abs(normal.y) * (source.height + created.height)) / 2;
  const distance = reach + NEW_SHAPE_GAP;
  return {
    ...created,
    x: center.x + normal.x * distance - created.width / 2,
    y: center.y + normal.y * distance - created.height / 2,
  };
}

function withBoundArrow<T extends ExcalidrawElement>(element: T, arrowId: string): T {
  return {
    ...element,
    boundElements: [...(element.boundElements ?? []), { id: arrowId, type: "arrow" }],
    version: element.version + 1,
    versionNonce: element.versionNonce + 1,
  };
}

function isLinear(element: ExcalidrawElement | undefined): element is ExcalidrawLinearElement {
  return element?.type === "arrow" || element?.type === "line";
}

function isShapeElement(element: ExcalidrawElement | null | undefined): element is Shape {
  return element !== null && element !== undefined && isShape(element);
}

function buildArrow(input: {
  source: Shape;
  side: Side;
  target: Shape;
  targetSide: Side;
  kind: ConnectKind;
  create: CreateElements;
}): ExcalidrawLinearElement | null {
  const { source, side, target, targetSide, kind, create } = input;
  const start = bindingPoint(source, side, BINDING_GAP);
  const end = bindingPoint(target, targetSide, BINDING_GAP);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const [base] = create([
    {
      type: "arrow",
      x: start.x,
      y: start.y,
      width: Math.abs(dx),
      height: Math.abs(dy),
      points: [
        [0, 0],
        [dx, dy],
      ],
      startArrowhead: null,
      endArrowhead: kind === "arrow" ? "arrow" : null,
      roundness: null,
      ...styleOf(source),
    },
  ]);
  if (!isLinear(base)) return null;
  return {
    ...base,
    x: start.x,
    y: start.y,
    width: Math.abs(dx),
    height: Math.abs(dy),
    points: [
      [0, 0],
      [dx, dy],
    ],
    startBinding: { elementId: source.id, focus: 0, gap: BINDING_GAP },
    endBinding: { elementId: target.id, focus: 0, gap: BINDING_GAP },
  };
}

export function connectElements(request: ConnectionRequest): ConnectionResult | null {
  const { elements, source, side, placement, kind, create } = request;
  const draft = request.target ? null : create([shapeDraft(source)])[0];
  const created = isShapeElement(draft) ? placeNewShape({ created: draft, source, side, placement }) : null;
  const target = request.target ?? created;
  if (!target) return null;
  const towards = placement.kind === "tap" || request.target ? sideAnchor(source, side) : centerOf(source);
  const targetSide = created && placement.kind === "tap" ? oppositeSide(side) : facingSide(target, towards);
  const arrow = buildArrow({ source, side, target, targetSide, kind, create });
  if (!arrow) return null;
  const updated = elements.map((element) =>
    element.id === source.id || element.id === target.id ? withBoundArrow(element, arrow.id) : element,
  );
  const added: ExcalidrawElement[] = created ? [withBoundArrow(created, arrow.id), arrow] : [arrow];
  return { elements: [...updated, ...added], arrowId: arrow.id, newShapeId: created?.id ?? null };
}
