import { useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { Link } from "@tanstack/react-router";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { MAX_NOTE_LENGTH } from "../../../convex/library/document";
import { BLOCKED_PLATFORM_LABEL, blockedPlatform, isMediaLink } from "../../../convex/library/linkKind";
import { Button, IconButton, TextArea } from "@/components/ui";
import { BookOpen } from "@/components/ui/icons";
import { bookmarkError } from "@/lib/bookmarks";

type State =
  | { step: "idle" }
  | { step: "saving" }
  | { step: "note" }
  | { step: "saved"; documentId: Id<"documents">; duplicate: boolean }
  | { step: "failed"; message: string };

export function useSaveToLibrary(url: string) {
  const save = useMutation(api.documents.save);
  const [state, setState] = useState<State>({ step: "idle" });
  const platform = blockedPlatform(url);
  const needsNote = platform !== null && !isMediaLink(url);

  const send = async (note?: string) => {
    setState({ step: "saving" });
    try {
      const result = await save(note ? { url, note } : { url });
      setState({ step: "saved", documentId: result.documentId, duplicate: result.duplicate });
    } catch (e) {
      setState({ step: "failed", message: bookmarkError(e) });
    }
  };

  return {
    state,
    platform: platform && BLOCKED_PLATFORM_LABEL[platform],
    start: () => (needsNote ? setState({ step: "note" }) : void send()),
    send,
    close: () => setState({ step: "idle" }),
  };
}

type Saving = ReturnType<typeof useSaveToLibrary>;

export function SaveButton({ saving, title }: Readonly<{ saving: Saving; title: string }>) {
  return (
    <IconButton
      icon={BookOpen}
      label={`Save ${title} to the Library`}
      disabled={saving.state.step === "saving"}
      onClick={saving.start}
    />
  );
}

function NoteForm({ saving }: Readonly<{ saving: Saving }>) {
  const [note, setNote] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (note.trim()) void saving.send(note);
  };
  return (
    <form className="bm-form" onSubmit={submit}>
      <p className="bm-note">{saving.platform} blocks the app. Your note and the public preview are the text.</p>
      <TextArea
        autoFocus
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="Add a note (required)"
        aria-label="Note"
        maxLength={MAX_NOTE_LENGTH}
        rows={2}
      />
      <div className="bm-actions">
        <Button variant="secondary" size="sm" onClick={saving.close}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!note.trim()}>
          Save to Library
        </Button>
      </div>
    </form>
  );
}

export function SaveStatus({ saving }: Readonly<{ saving: Saving }>) {
  const { state } = saving;
  if (state.step === "note") return <NoteForm saving={saving} />;
  if (state.step === "failed") {
    return (
      <p className="bm-error" role="alert">
        Not saved to the Library: {state.message}
      </p>
    );
  }
  if (state.step === "idle") return null;
  return (
    <p className="bm-note" role="status">
      {state.step === "saving" ? (
        "Saving to the Library…"
      ) : (
        <>
          {state.duplicate ? "This link is already in your Library. " : "Saved to the Library. "}
          <Link to="/library" search={{ document: state.documentId }}>
            Show it
          </Link>
        </>
      )}
    </p>
  );
}
