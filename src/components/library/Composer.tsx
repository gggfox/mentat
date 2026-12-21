import { useRef, useState } from "react";
import { useMutation } from "convex/react";
import { AlertTriangle, ImagePlus, Link2, Plus, X } from "@/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { MAX_NOTE_LENGTH } from "../../../convex/library/document";
import { ALLOWED_IMAGE_TYPES, PICTURE_CONFIG } from "../../../convex/library/picture";
import { BLOCKED_PLATFORM_LABEL, blockedPlatform, isMediaLink } from "../../../convex/library/linkKind";
import { Button, Input, InputGroup, TextArea } from "@/components/ui";
import { isImeComposing } from "@/utils/isImeComposing";
import { errorMessage } from "./format";

type DocumentId = Id<"documents">;

type ComposerProps = {
  duplicateId: DocumentId | null;
  onDuplicate: (id: DocumentId | null) => void;
  onShowDuplicate: (id: DocumentId) => void;
};

/** The link box, the optional note, and the Save button. */
export function Composer({ duplicateId, onDuplicate, onShowDuplicate }: Readonly<ComposerProps>) {
  const save = useMutation(api.documents.save);
  const generateUploadUrl = useMutation(api.pictures.generateUploadUrl);
  const savePicture = useMutation(api.pictures.save);
  const fileInput = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const platform = blockedPlatform(url);
  const noteRequired = platform !== null && !isMediaLink(url);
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

  const handleFile = async (file: File | undefined) => {
    if (!file || saving) return;
    setSaving(true);
    setError(null);
    onDuplicate(null);
    try {
      if (file.size > PICTURE_CONFIG.maxImageBytes) {
        throw new Error("The picture is larger than 5 MB");
      }
      const response = await fetch(await generateUploadUrl(), {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!response.ok) throw new Error("The upload failed");
      const { storageId } = (await response.json()) as { storageId: Id<"_storage"> };
      const saved = await savePicture({ storageId, fileName: file.name, note: note || undefined });
      if (saved.error) throw new Error(saved.error);
      closeNote();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const closeNote = () => {
    setNote("");
    setShowNote(false);
  };

  return (
    <div className="library-composer">
      <InputGroup>
        <Input
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError(null);
            onDuplicate(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !isImeComposing(e)) void handleSave();
          }}
          placeholder="Paste a link to save"
          inputMode="url"
          aria-label="Link"
          leading={<Link2 size={18} aria-hidden />}
        />
        <Button onClick={handleSave} disabled={!url.trim() || noteMissing} loading={saving}>
          Save
        </Button>
      </InputGroup>

      {(showNote || noteRequired) && (
        <TextArea
          autoFocus={!noteRequired}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void handleSave();
            if (e.key === "Escape") closeNote();
          }}
          placeholder={noteRequired ? "Add a note (required)" : "Why do you save this? (optional)"}
          aria-label="Note"
          maxLength={MAX_NOTE_LENGTH}
          rows={2}
        />
      )}

      <div className="library-composer-footer">
        <input
          ref={fileInput}
          type="file"
          hidden
          accept={ALLOWED_IMAGE_TYPES.join(",")}
          aria-label="Picture file"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        <Button variant="ghost" size="sm" icon={ImagePlus} disabled={saving} onClick={() => fileInput.current?.click()}>
          Upload a picture
        </Button>
        {isMediaLink(url) && (
          <span role="status">The worker gets the audio and makes the text. This can take some minutes.</span>
        )}
        {noteRequired && platform ? (
          <span role="status">
            {BLOCKED_PLATFORM_LABEL[platform]} blocks the app. Your note and the public preview are the text.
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
