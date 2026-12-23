import { describe, expect, test } from "vitest";
import {
  BINDING_GAP,
  type CreateElements,
  centerOf,
  connectElements,
  containsPoint,
  facingSide,
  findDropTarget,
  HANDLE_OFFSET_PX,
  HANDLE_TOUCH_PX,
  isShape,
  layoutHandles,
  type Shape,
  screenToScene,
  sceneToScreen,
  sideAnchor,
} from "./diagramConnect";

const COMMON = {
  angle: 0,
  strokeColor: "#1d3f9e",
  backgroundColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 1,
  strokeStyle: "solid",
  roughness: 0,
  opacity: 100,
  groupIds: [],
  frameId: null,
  index: null,
  roundness: null,
  seed: 1,
  isDeleted: false,
  boundElements: null,
  version: 1,
  versionNonce: 1,
  updated: 1,
  link: null,
  locked: false,
} as const;

function box(id: string, x: number, y: number, type: "rectangle" | "ellipse" | "diamond" = "rectangle"): Shape {
  return { ...COMMON, id, type, x, y, width: 100, height: 60 };
}

let counter = 0;
const create: CreateElements = (skeletons) =>
  skeletons.map((skeleton) => {
    counter += 1;
    const id = `new-${counter}`;
    if (skeleton.type === "arrow") {
      return {
        ...COMMON,
        id,
        type: "arrow",
        x: skeleton.x,
        y: skeleton.y,
        width: 0,
        height: 0,
        points: [
          [0, 0],
          [0, 0],
        ],
        lastCommittedPoint: null,
        startBinding: null,
        endBinding: null,
        startArrowhead: null,
        endArrowhead: skeleton.endArrowhead ?? null,
        elbowed: false,
      };
    }
    const type = skeleton.type === "ellipse" || skeleton.type === "diamond" ? skeleton.type : "rectangle";
    return box(id, 0, 0, type);
  });

const viewport = { scrollX: 0, scrollY: 0, zoom: 1 };

describe("geometry", () => {
  test("side anchors are the side midpoints", () => {
    const a = box("a", 10, 20);
    expect(sideAnchor(a, "top")).toEqual({ x: 60, y: 20 });
    expect(sideAnchor(a, "right")).toEqual({ x: 110, y: 50 });
    expect(sideAnchor(a, "bottom")).toEqual({ x: 60, y: 80 });
    expect(sideAnchor(a, "left")).toEqual({ x: 10, y: 50 });
  });

  test("a rotated shape rotates its anchors", () => {
    const a = { ...box("a", 0, 0), angle: Math.PI / 2 };
    const right = sideAnchor(a, "right");
    expect(right.x).toBeCloseTo(50);
    expect(right.y).toBeCloseTo(80);
  });

  test("handles sit outside each side and keep the offset at any zoom", () => {
    const a = box("a", 400, 400);
    const bounds = { width: 2000, height: 2000 };
    for (const zoom of [0.5, 1, 2]) {
      const spots = layoutHandles({ element: a, viewport: { scrollX: 0, scrollY: 0, zoom }, bounds });
      const top = spots.find((s) => s.side === "top");
      const right = spots.find((s) => s.side === "right");
      expect(top?.y).toBeCloseTo(400 * zoom - HANDLE_OFFSET_PX);
      expect(right?.x).toBeCloseTo(500 * zoom + HANDLE_OFFSET_PX);
    }
  });

  test("handles follow scroll", () => {
    const a = box("a", 100, 100);
    const bounds = { width: 1000, height: 1000 };
    const before = layoutHandles({ element: a, viewport, bounds });
    const after = layoutHandles({ element: a, viewport: { ...viewport, scrollX: 40, scrollY: -30 }, bounds });
    expect(after[1]?.x).toBeCloseTo((before[1]?.x ?? 0) + 40);
    expect(after[1]?.y).toBeCloseTo((before[1]?.y ?? 0) - 30);
  });

  test("handles stay inside the canvas and the touch size is 44px", () => {
    const spots = layoutHandles({ element: box("a", -500, -500), viewport, bounds: { width: 375, height: 600 } });
    expect(HANDLE_TOUCH_PX).toBeGreaterThanOrEqual(44);
    for (const spot of spots) {
      expect(spot.x).toBeGreaterThanOrEqual(HANDLE_TOUCH_PX / 2);
      expect(spot.y).toBeGreaterThanOrEqual(HANDLE_TOUCH_PX / 2);
    }
  });

  test("scene and screen coordinates convert both ways", () => {
    const vp = { scrollX: 15, scrollY: -8, zoom: 1.5 };
    const point = { x: 33, y: 71 };
    const back = screenToScene(sceneToScreen(point, vp), vp);
    expect(back.x).toBeCloseTo(point.x);
    expect(back.y).toBeCloseTo(point.y);
  });

  test("hit tests follow the shape outline", () => {
    const corner = { x: 1, y: 1 };
    expect(containsPoint(box("r", 0, 0), corner)).toBe(true);
    expect(containsPoint(box("e", 0, 0, "ellipse"), corner)).toBe(false);
    expect(containsPoint(box("d", 0, 0, "diamond"), corner)).toBe(false);
    expect(containsPoint(box("d", 0, 0, "diamond"), centerOf(box("d", 0, 0)))).toBe(true);
  });

  test("the drop target is the top shape and never the source or a deleted shape", () => {
    const source = box("s", 0, 0);
    const low = box("low", 300, 0);
    const high = box("high", 310, 0);
    const gone = { ...box("gone", 310, 0), isDeleted: true };
    const elements = [source, low, high, gone];
    const point = { x: 350, y: 30 };
    expect(findDropTarget({ elements, point, sourceId: "s", tolerance: 0 })?.id).toBe("high");
    expect(findDropTarget({ elements, point: { x: 50, y: 30 }, sourceId: "s", tolerance: 0 })).toBeNull();
    expect(findDropTarget({ elements, point: { x: 900, y: 900 }, sourceId: "s", tolerance: 0 })).toBeNull();
  });

  test("bound text and deleted elements are not shapes", () => {
    expect(isShape(box("a", 0, 0))).toBe(true);
    expect(isShape({ ...box("a", 0, 0), isDeleted: true })).toBe(false);
  });

  test("facing side picks the side that looks at the point", () => {
    const a = box("a", 0, 0);
    expect(facingSide(a, { x: 500, y: 30 })).toBe("right");
    expect(facingSide(a, { x: -500, y: 30 })).toBe("left");
    expect(facingSide(a, { x: 50, y: -500 })).toBe("top");
    expect(facingSide(a, { x: 50, y: 500 })).toBe("bottom");
  });
});

describe("connectElements", () => {
  const source = box("a", 0, 0);
  const target = box("b", 300, 0);

  test("binds both ends and both shapes for an arrow", () => {
    const result = connectElements({
      elements: [source, target],
      source,
      side: "right",
      target,
      placement: { kind: "tap" },
      kind: "arrow",
      create,
    });
    const arrow = result?.elements.find((e) => e.id === result.arrowId);
    expect(arrow?.type).toBe("arrow");
    if (arrow?.type !== "arrow") throw new Error("no arrow");
    expect(arrow.startBinding?.elementId).toBe("a");
    expect(arrow.endBinding?.elementId).toBe("b");
    expect(arrow.endArrowhead).toBe("arrow");
    expect(arrow.x).toBeCloseTo(100 + BINDING_GAP);
    expect(arrow.points[1]?.[0]).toBeCloseTo(300 - BINDING_GAP - (100 + BINDING_GAP));
    for (const id of ["a", "b"]) {
      const shape = result?.elements.find((e) => e.id === id);
      expect(shape?.boundElements).toEqual([{ id: result?.arrowId, type: "arrow" }]);
      expect(shape?.version).toBe(2);
    }
    expect(result?.newShapeId).toBeNull();
    expect(result?.elements).toHaveLength(3);
  });

  test("a line has no arrowhead but is still bound", () => {
    const result = connectElements({
      elements: [source, target],
      source,
      side: "right",
      target,
      placement: { kind: "tap" },
      kind: "line",
      create,
    });
    const arrow = result?.elements.find((e) => e.id === result.arrowId);
    if (arrow?.type !== "arrow") throw new Error("no arrow");
    expect(arrow.endArrowhead).toBeNull();
    expect(arrow.startArrowhead).toBeNull();
    expect(arrow.startBinding?.elementId).toBe("a");
    expect(arrow.endBinding?.elementId).toBe("b");
  });

  test("a tap makes a new shape of the same type and size next to the source", () => {
    const ellipse = box("e", 0, 0, "ellipse");
    const result = connectElements({
      elements: [ellipse],
      source: ellipse,
      side: "bottom",
      target: null,
      placement: { kind: "tap" },
      kind: "arrow",
      create,
    });
    const created = result?.elements.find((e) => e.id === result.newShapeId);
    expect(created?.type).toBe("ellipse");
    expect(created?.width).toBe(100);
    expect(created?.height).toBe(60);
    expect(created?.x).toBeCloseTo(0);
    expect(created?.y).toBeGreaterThan(60);
    const arrow = result?.elements.find((e) => e.id === result.arrowId);
    if (arrow?.type !== "arrow") throw new Error("no arrow");
    expect(arrow.startBinding?.elementId).toBe("e");
    expect(arrow.endBinding?.elementId).toBe(result?.newShapeId);
    expect(created?.boundElements).toEqual([{ id: result?.arrowId, type: "arrow" }]);
    expect(result?.elements).toHaveLength(3);
  });

  test("a drop on empty space centers the new shape on the drop point", () => {
    const result = connectElements({
      elements: [source],
      source,
      side: "right",
      target: null,
      placement: { kind: "drop", point: { x: 500, y: 200 } },
      kind: "arrow",
      create,
    });
    const created = result?.elements.find((e) => e.id === result.newShapeId);
    expect(created?.x).toBeCloseTo(450);
    expect(created?.y).toBeCloseTo(170);
  });

  test("the source keeps its earlier bound elements", () => {
    const busy = { ...source, boundElements: [{ id: "old", type: "arrow" as const }] };
    const result = connectElements({
      elements: [busy, target],
      source: busy,
      side: "right",
      target,
      placement: { kind: "tap" },
      kind: "arrow",
      create,
    });
    expect(result?.elements[0]?.boundElements).toHaveLength(2);
  });
});
