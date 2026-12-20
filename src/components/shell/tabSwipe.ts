export type SwipeDirection = "next" | "previous";

export type SwipeSample = {
  dx: number;
  dy: number;
};

export type SwipeRelease = {
  dx: number;
  ms: number;
  width: number;
};

const AXIS_LOCK_PX = 10;
const DISTANCE_SHARE = 0.3;
const MIN_FLICK_PX = 24;
const FLICK_PX_PER_MS = 0.11;
const EDGE_RESISTANCE = 0.2;

export function lockAxis({ dx, dy }: SwipeSample): "x" | "y" | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_LOCK_PX) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y";
}

export function directionOf(dx: number): SwipeDirection {
  return dx < 0 ? "next" : "previous";
}

export function dragOffset(dx: number, canMove: boolean): number {
  return canMove ? dx : dx * EDGE_RESISTANCE;
}

export function shouldCommit({ dx, ms, width }: SwipeRelease): boolean {
  const distance = Math.abs(dx);
  if (distance >= width * DISTANCE_SHARE) return true;
  return distance >= MIN_FLICK_PX && distance / Math.max(ms, 1) > FLICK_PX_PER_MS;
}

const NO_SWIPE =
  'input, textarea, select, [contenteditable], [data-no-swipe], dialog, [role="dialog"], .modal-backdrop';

export function blocksSwipe(target: Element): boolean {
  return target.closest(NO_SWIPE) !== null;
}
