import type { KeyboardEvent } from "react";

/**
 * Returns true when a keydown event is part of an IME composition.
 *
 * Use this check before you act on `Enter`.
 * An IME uses `Enter` to confirm the conversion candidate.
 *
 * The `keyCode === 229` check is necessary for Safari.
 * Safari sets `isComposing` to false before the confirming `Enter` keydown.
 */
export function isImeComposing(e: KeyboardEvent): boolean {
  return e.nativeEvent.isComposing || e.keyCode === 229;
}
