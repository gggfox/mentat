import { useState, type FormEvent } from "react";
import { Button, Input } from "@/components/ui";
import { bookmarkError, tagsFromText } from "@/lib/bookmarks";
import { draftFolder, draftOf, FolderPicker } from "./FolderNav";
import type { Folders } from "./useFolders";

export type BookmarkValues = { url: string; title: string; folder: string[]; tags: string[] };

type BookmarkFormProps = {
  folders: Folders;
  initial: BookmarkValues;
  submitLabel: string;
  onSubmit: (values: BookmarkValues) => Promise<void>;
  onCancel?: () => void;
};

export function BookmarkForm({ folders, initial, submitLabel, onSubmit, onCancel }: Readonly<BookmarkFormProps>) {
  const [url, setUrl] = useState(initial.url);
  const [title, setTitle] = useState(initial.title);
  const [folder, setFolder] = useState(() => draftOf(initial.folder));
  const [tags, setTags] = useState(initial.tags.join(", "));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ url, title, folder: draftFolder(folder), tags: tagsFromText(tags) });
    } catch (e) {
      setError(bookmarkError(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="bm-form" onSubmit={(event) => void submit(event)}>
      <Input
        value={url}
        onChange={(event) => setUrl(event.target.value)}
        placeholder="Link"
        aria-label="Link"
        inputMode="url"
        required
      />
      <Input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="Title (optional)"
        aria-label="Title"
      />
      <FolderPicker folders={folders} value={folder} onChange={setFolder} />
      <Input
        value={tags}
        onChange={(event) => setTags(event.target.value)}
        placeholder="Tags, separated by commas (optional)"
        aria-label="Tags"
      />
      {error && (
        <p className="bm-error" role="alert">
          {error}
        </p>
      )}
      <div className="bm-actions">
        {onCancel && (
          <Button variant="secondary" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" size="sm" loading={saving} disabled={!url.trim()}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
