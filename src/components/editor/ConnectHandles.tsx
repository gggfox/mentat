import { CaptureUpdateAction, convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  type ConnectKind,
  containsPoint,
  DROP_TOLERANCE_PX,
  connectElements,
  findDropTarget,
  HANDLE_TOUCH_PX,
  isShape,
  layoutHandles,
  type Placement,
  type Point,
  type Shape,
  type Side,
  screenToScene,
  sceneToScreen,
  TAP_DISTANCE_PX,
  type Viewport,
} from "./diagramConnect";

type View = { shape: Shape; viewport: Viewport };

type DragState = { side: Side; start: Point; origin: Point; pointer: Point; target: Shape | null };

function isBusy(appState: AppState): boolean {
  return Boolean(
    appState.selectedElementsAreBeingDragged ||
      appState.resizingElement ||
      appState.editingTextElement ||
      appState.newElement ||
      appState.multiElement ||
      appState.selectionElement ||
      appState.openDialog ||
      appState.openMenu ||
      appState.openPopup ||
      appState.contextMenu ||
      appState.activeTool.type !== "selection",
  );
}

function readView(api: ExcalidrawImperativeAPI): View | null {
  const appState = api.getAppState();
  const ids = Object.keys(appState.selectedElementIds).filter((id) => appState.selectedElementIds[id]);
  if (ids.length !== 1 || isBusy(appState)) return null;
  const shape = api.getSceneElements().find((element) => element.id === ids[0]);
  if (!shape || !isShape(shape)) return null;
  return { shape, viewport: { scrollX: appState.scrollX, scrollY: appState.scrollY, zoom: appState.zoom.value } };
}

function sameView(a: View | null, b: View | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.shape.id === b.shape.id &&
    a.shape.version === b.shape.version &&
    a.viewport.scrollX === b.viewport.scrollX &&
    a.viewport.scrollY === b.viewport.scrollY &&
    a.viewport.zoom === b.viewport.zoom
  );
}

function useSelectedView(api: ExcalidrawImperativeAPI): View | null {
  const [view, setView] = useState<View | null>(null);
  useEffect(() => {
    const refresh = () => {
      const next = readView(api);
      setView((previous) => (sameView(previous, next) ? previous : next));
    };
    refresh();
    return api.onChange(refresh);
  }, [api]);
  return view;
}

function connect(input: {
  api: ExcalidrawImperativeAPI;
  source: Shape;
  side: Side;
  target: Shape | null;
  placement: Placement;
  kind: ConnectKind;
}) {
  const { api, source, side, target, placement, kind } = input;
  const result = connectElements({
    elements: api.getSceneElementsIncludingDeleted(),
    source,
    side,
    target,
    placement,
    kind,
    create: (skeletons) => convertToExcalidrawElements(skeletons, { regenerateIds: true }),
  });
  if (!result) return;
  const selectedId = result.newShapeId ?? source.id;
  api.updateScene({
    elements: result.elements,
    appState: { selectedElementIds: { [selectedId]: true } },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function DragPreview({ drag, viewport }: Readonly<{ drag: DragState; viewport: Viewport }>) {
  const target = drag.target;
  const corner = target ? sceneToScreen({ x: target.x, y: target.y }, viewport) : null;
  return (
    <>
      <svg className="diagram-connect-preview" aria-hidden="true">
        <line x1={drag.start.x} y1={drag.start.y} x2={drag.pointer.x} y2={drag.pointer.y} />
      </svg>
      {target && corner && (
        <div
          className="diagram-connect-target"
          style={{
            left: corner.x,
            top: corner.y,
            width: target.width * viewport.zoom,
            height: target.height * viewport.zoom,
          }}
        />
      )}
    </>
  );
}

export default function ConnectHandles({ api, kind }: Readonly<{ api: ExcalidrawImperativeAPI; kind: ConnectKind }>) {
  const view = useSelectedView(api);
  const layerRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

  const toLocal = useCallback((event: ReactPointerEvent): Point => {
    const rect = layerRef.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  }, []);

  if (!view) return <div ref={layerRef} className="diagram-connect-layer" />;
  const { shape, viewport } = view;
  const rect = layerRef.current?.getBoundingClientRect();
  const bounds = { width: rect?.width ?? 0, height: rect?.height ?? 0 };
  const spots = bounds.width > 0 ? layoutHandles({ element: shape, viewport, bounds }) : [];

  const begin = (side: Side, spot: Point) => (event: ReactPointerEvent) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const origin = toLocal(event);
    setDrag({ side, start: spot, origin, pointer: origin, target: null });
  };

  const move = (event: ReactPointerEvent) => {
    if (!drag) return;
    const pointer = toLocal(event);
    const scene = screenToScene(pointer, viewport);
    const target = findDropTarget({
      elements: api.getSceneElements(),
      point: scene,
      sourceId: shape.id,
      tolerance: DROP_TOLERANCE_PX / viewport.zoom,
    });
    setDrag({ ...drag, pointer, target });
  };

  const finish = (event: ReactPointerEvent) => {
    if (!drag) return;
    const pointer = toLocal(event);
    const scene = screenToScene(pointer, viewport);
    const moved = distance(pointer, drag.origin) > TAP_DISTANCE_PX;
    const target = moved
      ? findDropTarget({
          elements: api.getSceneElements(),
          point: scene,
          sourceId: shape.id,
          tolerance: DROP_TOLERANCE_PX / viewport.zoom,
        })
      : null;
    const droppedOnSource = moved && containsPoint(shape, scene, DROP_TOLERANCE_PX / viewport.zoom);
    setDrag(null);
    if (droppedOnSource) return;
    const placement: Placement = moved ? { kind: "drop", point: scene } : { kind: "tap" };
    connect({ api, source: shape, side: drag.side, target, placement, kind });
  };

  return (
    <div ref={layerRef} className="diagram-connect-layer">
      {drag && <DragPreview drag={drag} viewport={viewport} />}
      {spots.map((spot) => (
        <button
          key={spot.side}
          type="button"
          className="diagram-connect-handle"
          data-side={spot.side}
          aria-label={`Connect from the ${spot.side} side`}
          style={{ left: spot.x, top: spot.y, width: HANDLE_TOUCH_PX, height: HANDLE_TOUCH_PX }}
          onPointerDown={begin(spot.side, spot)}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={() => setDrag(null)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            connect({ api, source: shape, side: spot.side, target: null, placement: { kind: "tap" }, kind });
          }}
        >
          <span aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
