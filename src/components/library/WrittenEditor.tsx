import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { MAX_WRITTEN_LENGTH, MAX_WRITTEN_TITLE_LENGTH } from "../../../convex/library/written";
import { RichEditor } from "@/components/editor/RichEditor";
import { Button, Input, Skeleton, SkeletonGroup } from "@/components/ui";
import { errorMessage } from "./format";

type DocumentId = Id<"documents">;
type WrittenNote = { _id: DocumentId; title: string; body: string };

type WrittenEditorProps = {
  /** The written Document to change, or null for a new note. */
  documentId: DocumentId | null;
  onClose: () => void;
};

/** The form for a written Document: a title and the rich editor. */
export function WrittenEditor({ documentId, onClose }: Readonly<WrittenEditorProps>) {
  const note = useQuery(api.written.get, documentId ? { id: documentId } : "skip");
  if (documentId && note === undefined) {
    return (
      <SkeletonGroup label="Loading the note" className="library-written">
        <Skeleton height={44} />
        <Skeleton height={120} />
      </SkeletonGroup>
    );
  }
  return <WrittenForm key={documentId ?? "new"} note={note ?? null} onClose={onClose} />;
}

function WrittenForm({ note, onClose }: Readonly<{ note: WrittenNote | null; onClose: () => void }>) {
  const create = useMutation(api.written.create);
  const update = useMutation(api.written.update);
  const [title, setTitle] = useState(note?.title ?? "");
  const [body, setBody] = useState(note?.body ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSave = title.trim() && body.trim() && body.length <= MAX_WRITTEN_LENGTH;

  const handleSave = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    setError(null);
    try {
      if (note) await update({ id: note._id, title, body });
      else await create({ title, body });
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="library-written">
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title"
        aria-label="Title"
        maxLength={MAX_WRITTEN_TITLE_LENGTH}
      />
      <RichEditor
        value={body}
        onChange={setBody}
        label="Note"
        placeholder="Write your note. Type / for blocks, $…$ for math."
        maxLength={MAX_WRITTEN_LENGTH}
      />
      {error && (
        <p className="library-message error" role="alert">
          {error}
        </p>
      )}
      <div className="library-written-actions">
        <Button variant="secondary" size="sm" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button size="sm" onClick={handleSave} disabled={!canSave} loading={saving}>
          {note ? "Save note" : "Add note"}
        </Button>
      </div>
    </div>
  );
}
