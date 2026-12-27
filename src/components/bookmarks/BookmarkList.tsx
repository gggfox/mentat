import { useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Button, UndoRow, useDialog, useUndoableRemove } from "@/components/ui";
import { bookmarkError } from "@/lib/bookmarks";
import { BookmarkRow, type Bookmark } from "./BookmarkRow";
import { SelectionBar } from "./SelectionBar";
import type { Folders } from "./useFolders";

export function useBookmarkRemoval() {
  const remove = useMutation(api.bookmarks.mutations.remove);
  const dialog = useDialog();
  const batches = useRef(new Map<string, Id<"bookmarks">[]>());
  const undoable = useUndoableRemove<string>((key) => {
    const ids = batches.current.get(key);
    if (!ids) return;
    void remove({ ids }).catch((e: unknown) =>
      dialog.notice({ title: "The delete failed", message: bookmarkError(e) }),
    );
  });
  const hidden = new Set(undoable.pending.flatMap((entry) => batches.current.get(entry.key) ?? []));

  return {
    pending: undoable.pending,
    undo: undoable.undo,
    isHidden: (id: Id<"bookmarks">) => hidden.has(id),
    remove: (ids: Id<"bookmarks">[], label: string) => {
      const key = ids.join(",");
      batches.current.set(key, ids);
      undoable.remove(key, label);
    },
  };
}

export type BookmarkRemoval = ReturnType<typeof useBookmarkRemoval>;

type BookmarkListProps = {
  bookmarks: readonly Bookmark[];
  folders: Folders;
  removal: BookmarkRemoval;
};

export function BookmarkList({ bookmarks, folders, removal }: Readonly<BookmarkListProps>) {
  const [chosen, setChosen] = useState<ReadonlySet<Id<"bookmarks">>>(new Set());
  const shown = bookmarks.filter((bookmark) => !removal.isHidden(bookmark.id));
  const selected = shown.filter((bookmark) => chosen.has(bookmark.id)).map((bookmark) => bookmark.id);
  const clear = () => setChosen(new Set());

  const select = (id: Id<"bookmarks">, on: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <>
      {removal.pending.map((entry) => (
        <UndoRow key={entry.key} label={entry.label} onUndo={() => removal.undo(entry.key)} />
      ))}
      {selected.length > 0 && (
        <SelectionBar
          folders={folders}
          ids={selected}
          onDone={clear}
          onRemove={() => {
            removal.remove(selected, `${selected.length} ${selected.length === 1 ? "Bookmark" : "Bookmarks"}`);
            clear();
          }}
        />
      )}
      {shown.length > 1 && (
        <Button
          variant="ghost"
          size="sm"
          className="bm-select-all"
          onClick={() => setChosen(new Set(shown.map((bookmark) => bookmark.id)))}
        >
          Select all shown
        </Button>
      )}
      <ul className="bm-list">
        {shown.map((bookmark) => (
          <BookmarkRow
            key={bookmark.id}
            bookmark={bookmark}
            folders={folders}
            selected={chosen.has(bookmark.id)}
            onSelect={(on) => select(bookmark.id, on)}
            onRemove={() => removal.remove([bookmark.id], bookmark.title)}
          />
        ))}
      </ul>
    </>
  );
}
