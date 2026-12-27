import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { addSummary } from "@/lib/bookmarks";
import { BookmarkForm, type BookmarkValues } from "./BookmarkForm";
import type { Folders } from "./useFolders";

type AddBookmarkProps = { folders: Folders; folder: string[] };

export function AddBookmark({ folders, folder }: Readonly<AddBookmarkProps>) {
  const add = useMutation(api.bookmarks.mutations.add);
  const [added, setAdded] = useState(0);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async (values: BookmarkValues) => {
    setMessage(null);
    setMessage(addSummary(await add(values)));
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
