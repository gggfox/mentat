import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { BOOKMARK_LIMITS } from "../../../convex/bookmarks/rules";
import { Button, HoldToRemove } from "@/components/ui";
import { bookmarkError } from "@/lib/bookmarks";
import { draftFolder, draftOf, FolderPicker } from "./FolderNav";
import type { Folders } from "./useFolders";

type SelectionBarProps = {
  folders: Folders;
  ids: Id<"bookmarks">[];
  onDone: () => void;
  onRemove: () => void;
};

export function SelectionBar({ folders, ids, onDone, onRemove }: Readonly<SelectionBarProps>) {
  const move = useMutation(api.bookmarks.mutations.move);
  const [moving, setMoving] = useState(false);
  const [folder, setFolder] = useState(() => draftOf([]));
  const [error, setError] = useState<string | null>(null);
  const count = `${ids.length} ${ids.length === 1 ? "Bookmark" : "Bookmarks"}`;
  const tooMany = ids.length > BOOKMARK_LIMITS.idsPerCall;

  const moveSelected = async () => {
    setError(null);
    try {
      await move({ ids, folder: draftFolder(folder) });
      onDone();
    } catch (e) {
      setError(bookmarkError(e));
    }
  };

  return (
    <section className="bm-selection" aria-label="Selection">
      <div className="bm-selection-head">
        <span role="status">{count} selected</span>
        <Button variant="ghost" size="sm" onClick={onDone}>
          Clear
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-expanded={moving}
          disabled={tooMany}
          onClick={() => setMoving(!moving)}
        >
          Move
        </Button>
      </div>
      {tooMany && <p className="bm-error">Select at most {BOOKMARK_LIMITS.idsPerCall} Bookmarks to move or delete.</p>}
      {moving && !tooMany && (
        <div className="bm-form">
          <FolderPicker folders={folders} value={folder} onChange={setFolder} />
          <Button size="sm" onClick={() => void moveSelected()}>
            Move {count}
          </Button>
        </div>
      )}
      {!tooMany && (
        <HoldToRemove name={count} onRemove={onRemove}>
          Hold to delete {count}
        </HoldToRemove>
      )}
      {error && (
        <p className="bm-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
