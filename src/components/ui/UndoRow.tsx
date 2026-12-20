import type { CSSProperties } from "react";
import { cx } from "./cx";
import { UNDO_MS } from "./undoQueue";
import "./ui.css";

type UndoRowProps = {
  label: string;
  onUndo: () => void;
  toast?: boolean;
};

const timerStyle: CSSProperties & Record<"--undo-ms", string> = { "--undo-ms": `${UNDO_MS}ms` };

export function UndoRow({ label, onUndo, toast = false }: Readonly<UndoRowProps>) {
  return (
    <div className={cx("ui-undo", toast && "toast")} role="status" style={timerStyle}>
      <span>Removed {label}</span>
      <button type="button" onClick={onUndo}>
        Undo
      </button>
    </div>
  );
}
