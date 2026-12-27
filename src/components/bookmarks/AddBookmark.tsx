import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { folderLabel } from "@/lib/bookmarks";
import { BookmarkForm, type BookmarkValues } from "./BookmarkForm";
import type { Folders } from "./useFolders";

type AddBookmarkProps = { folders: Folders; folder: string[] };

const RESULT = {
  added: "Added to",
  duplicate: "This link is already a Bookmark in",
  restored: "Restored from the Archive into",
} as const;

export function AddBookmark({ folders, folder }: Readonly<AddBookmarkProps>) {
  const add = useMutation(api.bookmarks.mutations.add);
  const [added, setAdded] = useState(0);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async (values: BookmarkValues) => {
    setMessage(null);
    const { status, bookmark } = await add(values);
    setMessage(`${RESULT[status]} ${folderLabel(bookmark.folder)}: ${bookmark.title}`);
    setAdded((count) => count + 1);
  };

  return (
    <>
      <BookmarkForm
        key={added}
        folders={folders}
        initial={{ url: "", title: "", folder, tags: [] }}
        submitLabel="Add"
        onSubmit={submit}
      />
      {message && (
        <p className="bm-note" role="status">
          {message}
        </p>
      )}
    </>
  );
}
