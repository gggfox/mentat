import { cx } from "./cx";
import "./ui.css";

type UndoRowProps = {
  label: string;
  onUndo: () => void;
  toast?: boolean;
};

export function UndoRow({ label, onUndo, toast = false }: Readonly<UndoRowProps>) {
  return (
    <div className={cx("ui-undo", toast && "toast")} role="status">
      <span>Removed {label}</span>
      <button type="button" onClick={onUndo}>
        Undo
      </button>
    </div>
  );
}
