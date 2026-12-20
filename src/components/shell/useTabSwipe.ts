import { useEffect, useRef } from "react";
import { directionOf, dragOffset, lockAxis, shouldCommit, type SwipeDirection } from "./tabSwipe";

const NO_SWIPE = "input, textarea, select, [contenteditable], [data-no-swipe], dialog, .modal-backdrop";
const PHONE_QUERY = "(max-width: 899px)";
const SNAP_BACK = "transform 200ms var(--ease-out)";

type SwipeOptions = {
  canMove: (direction: SwipeDirection) => boolean;
  onCommit: (direction: SwipeDirection, dx: number) => void;
};

function scrollsSideways(target: Element, stop: Element): boolean {
  for (let node: Element | null = target; node && node !== stop; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowX;
    if ((overflow === "auto" || overflow === "scroll") && node.scrollWidth > node.clientWidth) return true;
  }
  return false;
}

function startsSwipe(event: PointerEvent, root: HTMLElement): boolean {
  if (event.pointerType !== "touch" || !event.isPrimary) return false;
  if (!window.matchMedia(PHONE_QUERY).matches) return false;
  if (!(event.target instanceof Element)) return false;
  if (event.target.closest(NO_SWIPE)) return false;
  return !scrollsSideways(event.target, root);
}

type Gesture = { x: number; y: number; at: number; axis: "x" | "y" | null; dx: number };

export function useTabSwipe(element: HTMLElement | null, options: SwipeOptions) {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    if (!element) return;
    const canMove = (direction: SwipeDirection) => latest.current.canMove(direction);
    let gesture: Gesture | null = null;

    const pane = () => (element.firstElementChild instanceof HTMLElement ? element.firstElementChild : null);

    const settle = () => {
      const target = pane();
      if (!target) return;
      target.style.transition = SNAP_BACK;
      target.style.transform = "";
    };

    const down = (event: PointerEvent) => {
      if (gesture || !startsSwipe(event, element)) return;
      gesture = { x: event.clientX, y: event.clientY, at: event.timeStamp, axis: null, dx: 0 };
    };

    const move = (event: PointerEvent) => {
      if (!gesture || !event.isPrimary) return;
      const dx = event.clientX - gesture.x;
      gesture.axis ??= lockAxis({ dx, dy: event.clientY - gesture.y });
      if (gesture.axis === "y") {
        gesture = null;
        return;
      }
      if (gesture.axis !== "x") return;
      gesture.dx = dragOffset(dx, canMove(directionOf(dx)));
      const target = pane();
      if (!target) return;
      target.style.transition = "none";
      target.style.transform = `translateX(${gesture.dx}px)`;
    };

    const up = (event: PointerEvent) => {
      if (!gesture || !event.isPrimary) return;
      const done = gesture;
      gesture = null;
      if (done.axis !== "x") return;
      const direction = directionOf(done.dx);
      const release = { dx: done.dx, ms: event.timeStamp - done.at, width: element.clientWidth };
      if (canMove(direction) && shouldCommit(release)) latest.current.onCommit(direction, done.dx);
      else settle();
    };

    const cancel = () => {
      if (gesture?.axis === "x") settle();
      gesture = null;
    };

    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", cancel);
    return () => {
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", cancel);
    };
  }, [element]);
}
