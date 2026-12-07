import { useState } from "react";
import { useMutation } from "convex/react";
import { AlertTriangle, Link2, Plus, X } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { MAX_NOTE_LENGTH } from "../../../convex/library/document";
import {
  BLOCKED_PLATFORM_LABEL,
  blockedPlatform,
} from "../../../convex/library/linkKind";
import { Button, Input, TextArea } from "@/components/ui";
import { isImeComposing } from "@/utils/isImeComposing";
import { errorMessage } from "./format";

type DocumentId = Id<"documents">;

type ComposerProps = {
  duplicateId: DocumentId | null;
  onDuplicate: (id: DocumentId | null) => void;
  onShowDuplicate: (id: DocumentId) => void;
};

/** The link box, the optional note, and the Save button. */
export function Composer({
  duplicateId,
  onDuplicate,
  onShowDuplicate,
}: Readonly<ComposerProps>) {
  const save = useMutation(api.documents.save);
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const platform = blockedPlatform(url);
  const noteRequired = platform !== null;
  const noteMissing = noteRequired && !note.trim();

  const handleSave = async () => {
    if (!url.trim() || saving || noteMissing) return;
    setSaving(true);
    setError(null);
    onDuplicate(null);
    try {
      const result = await save({ url, note: note || undefined });
      if (result.duplicate) {
        onDuplicate(result.documentId);
      } else {
        setUrl("");
        closeNote();
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const closeNote = () => {
    setNote("");
    setShowNote(false);
  };

  return (
    <div className="library-composer">
      <Input
        value={url}
        onChange={(e) => {
          setUrl(e.target.value);
          setError(null);
          onDuplicate(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !isImeComposing(e)) handleSave();
        }}
        placeholder="Paste a link to save"
        inputMode="url"
        aria-label="Link"
        leading={<Link2 size={18} />}
        trailing={
          <Button
            size="sm"
            onClick={handleSave}
            disabled={!url.trim() || noteMissing}
            loading={saving}
          >
            Save
          </Button>
        }
      />

      {(showNote || noteRequired) && (
        <TextArea
          autoFocus={!noteRequired}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSave();
            if (e.key === "Escape") closeNote();
          }}
          placeholder={
            noteRequired
              ? "Add a note (required)"
              : "Why do you save this? (optional)"
          }
          aria-label="Note"
          maxLength={MAX_NOTE_LENGTH}
          rows={2}
        />
      )}

      <div className="library-composer-footer">
        {noteRequired ? (
          <span role="status">
            {BLOCKED_PLATFORM_LABEL[platform]} blocks the app. Your note and
            the public preview are the text.
          </span>
        ) : showNote ? (
          <Button variant="ghost" size="sm" icon={X} onClick={closeNote}>
            Remove note
          </Button>
        ) : (
          <Button variant="ghost" size="sm" icon={Plus} onClick={() => setShowNote(true)}>
            Add a note
          </Button>
        )}
      </div>

      {error && (
        <div className="library-message error" role="alert">
          <AlertTriangle size={16} aria-hidden />
          <span>{error}</span>
        </div>
      )}
      {duplicateId && (
        <div className="library-message warning" role="status">
          <AlertTriangle size={16} aria-hidden />
          <span>This link is already in your Library.</span>
          <Button
            variant="link"
            size="sm"
            className="library-message-action"
            onClick={() => onShowDuplicate(duplicateId)}
          >
            Show it
          </Button>
        </div>
      )}
    </div>
  );
}
