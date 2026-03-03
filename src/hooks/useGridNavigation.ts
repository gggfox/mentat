import { useState, useCallback, useEffect, useRef } from "react";

interface UseGridNavigationOptions {
  rows: number;
  cols: number;
  onSelect?: (row: number, col: number) => void;
  enabled?: boolean;
}

export function useGridNavigation({
  rows,
  cols,
  onSelect,
  enabled = true,
}: UseGridNavigationOptions) {
  const [focusedRow, setFocusedRow] = useState(-1);
  const [focusedCol, setFocusedCol] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!enabled || rows === 0 || cols === 0) return;

      let r = focusedRow;
      let c = focusedCol;

      if (r < 0 || c < 0) {
        if (
          ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)
        ) {
          setFocusedRow(0);
          setFocusedCol(0);
          e.preventDefault();
          return;
        }
      }

      switch (e.key) {
        case "ArrowUp":
          r = Math.max(0, r - 1);
          e.preventDefault();
          break;
        case "ArrowDown":
          r = Math.min(rows - 1, r + 1);
          e.preventDefault();
          break;
        case "ArrowLeft":
          c = Math.max(0, c - 1);
          e.preventDefault();
          break;
        case "ArrowRight":
          c = Math.min(cols - 1, c + 1);
          e.preventDefault();
          break;
        case "Enter":
        case " ":
          if (r >= 0 && c >= 0) {
            onSelect?.(r, c);
            e.preventDefault();
          }
          return;
        case "Escape":
          setFocusedRow(-1);
          setFocusedCol(-1);
          e.preventDefault();
          return;
        default:
          return;
      }

      setFocusedRow(r);
      setFocusedCol(c);
    },
    [enabled, rows, cols, focusedRow, focusedCol, onSelect]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !enabled) return;

    container.addEventListener("keydown", handleKeyDown);
    return () => container.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown, enabled]);

  const resetFocus = useCallback(() => {
    setFocusedRow(-1);
    setFocusedCol(-1);
  }, []);

  return {
    focusedRow,
    focusedCol,
    containerRef,
    resetFocus,
    isFocused: (row: number, col: number) =>
      row === focusedRow && col === focusedCol,
  };
}
