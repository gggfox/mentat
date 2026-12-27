import { useState } from "react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { parseFolder, sameFolder } from "../../../convex/bookmarks/rules";
import { siteName } from "@/components/library/format";
import { Checkbox, HoldToRemove, IconButton } from "@/components/ui";
import { Pencil } from "@/components/ui/icons";
import { folderLabel } from "@/lib/bookmarks";
import { BookmarkForm, type BookmarkValues } from "./BookmarkForm";
import { SaveButton, SaveStatus, useSaveToLibrary } from "./SaveToLibrary";
import type { Folders } from "./useFolders";

export type Bookmark = FunctionReturnType<typeof api.bookmarks.queries.search>["bookmarks"][number];

type RowProps = {
  bookmark: Bookmark;
  folders: Folders;
  selected: boolean;
  onSelect: (selected: boolean) => void;
  onRemove: () => void;
};

type EditProps = Pick<RowProps, "bookmark" | "folders" | "onRemove"> & { onClose: () => void };

function BookmarkEditor({ bookmark, folders, onRemove, onClose }: Readonly<EditProps>) {
  const edit = useMutation(api.bookmarks.mutations.edit);
  const move = useMutation(api.bookmarks.mutations.move);

  const submit = async ({ folder, ...fields }: BookmarkValues) => {
    parseFolder(folder);
    await edit({ id: bookmark.id, ...fields });
    if (!sameFolder(folder, bookmark.folder)) await move({ ids: [bookmark.id], folder });
    onClose();
  };

  return (
    <div className="bm-editor">
      <BookmarkForm folders={folders} initial={bookmark} submitLabel="Save" onSubmit={submit} onCancel={onClose} />
      <HoldToRemove name={bookmark.title} onRemove={onRemove}>
        Hold to delete
      </HoldToRemove>
    </div>
  );
}

export function BookmarkLink({ url, title }: Readonly<{ url: string; title: string }>) {
  return (
    <a className="bm-link" href={url} target="_blank" rel="noopener noreferrer">
      {title}
    </a>
  );
}

export function BookmarkRow({ bookmark, folders, selected, onSelect, onRemove }: Readonly<RowProps>) {
  const [editing, setEditing] = useState(false);
  const saving = useSaveToLibrary(bookmark.url);

  return (
    <li className="bm-row">
      <div className="bm-row-main">
        <Checkbox checked={selected} onChange={onSelect} label={`Select ${bookmark.title}`} />
        <div className="bm-row-text">
          <BookmarkLink url={bookmark.url} title={bookmark.title} />
          <p className="bm-meta">
            <span>{siteName(bookmark.url)}</span>
            {bookmark.folder.length > 0 && <span>{folderLabel(bookmark.folder)}</span>}
            {bookmark.tags.map((tag) => (
              <b key={tag}>{tag}</b>
            ))}
          </p>
        </div>
        <SaveButton saving={saving} title={bookmark.title} />
        <IconButton
          icon={Pencil}
          label={`Edit ${bookmark.title}`}
          aria-expanded={editing}
          onClick={() => setEditing(!editing)}
        />
      </div>
      <SaveStatus saving={saving} />
      {editing && (
        <BookmarkEditor bookmark={bookmark} folders={folders} onRemove={onRemove} onClose={() => setEditing(false)} />
      )}
    </li>
  );
}
