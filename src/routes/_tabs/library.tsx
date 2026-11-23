import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import {
  AlertTriangle,
  BookOpen,
  Link2,
  Loader2,
  Plus,
  RotateCw,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  DocumentStatus,
  MAX_NOTE_LENGTH,
} from "../../../convex/library/document";
import { EmptyState } from "@/components/EmptyState";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Role, useRole } from "@/hooks/useRole";
import { isImeComposing } from "@/utils/isImeComposing";
import "@/styles/library.css";

export const Route = createFileRoute("/_tabs/library")({
  component: LibraryScreen,
});

type DocumentId = Id<"documents">;

function LibraryScreen() {
  const role = useRole();
  if (role === undefined) return null;
  if (role !== Role.Admin) {
    return (
      <EmptyState
        icon={BookOpen}
        title="No access"
        subtitle="Only an admin can use the Library."
      />
    );
  }
  return <Library />;
}

function Library() {
  const documents = useQuery(api.documents.list);
  const remove = useMutation(api.documents.remove);
  const retry = useMutation(api.documents.retry);

  const [duplicateId, setDuplicateId] = useState<DocumentId | null>(null);
  const [highlightId, setHighlightId] = useState<DocumentId | null>(null);
  const rowRefs = useRef(new Map<DocumentId, HTMLDivElement>());

  useEffect(() => {
    if (!highlightId) return;
    rowRefs.current
      .get(highlightId)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = setTimeout(() => setHighlightId(null), 2500);
    return () => clearTimeout(timer);
  }, [highlightId]);

  const handleRetry = async (id: DocumentId) => {
    try {
      await retry({ id });
    } catch (e) {
      alert(errorMessage(e));
    }
  };

  const handleDelete = async (id: DocumentId, title: string) => {
    if (!window.confirm(`Delete "${title}" from the Library?`)) return;
    try {
      await remove({ id });
      if (duplicateId === id) setDuplicateId(null);
    } catch (e) {
      alert(errorMessage(e));
    }
  };

  return (
    <div className="screen">
      <ScreenHeader title="Library" />
      <div className="scroll-area">
        <div className="library-column">
          <Composer
            duplicateId={duplicateId}
            onDuplicate={setDuplicateId}
            onOpenDuplicate={(id) => setHighlightId(id)}
          />

          {documents && documents.length > 0 && (
            <>
              <div className="library-list-header">
                <span>Documents</span>
                <span>{documents.length}</span>
              </div>
              <div className="library-list">
                {documents.map((document) => {
                  const title = document.title ?? document.url;
                  return (
                    <div
                      key={document._id}
                      ref={(element) => {
                        if (element) rowRefs.current.set(document._id, element);
                        else rowRefs.current.delete(document._id);
                      }}
                      className={`library-row${highlightId === document._id ? " highlight" : ""}`}
                    >
                      <div className="library-row-icon" aria-hidden>
                        {siteName(document.url).charAt(0)}
                      </div>
                      <div className="library-row-body">
                        <a
                          className="library-row-title"
                          href={document.url}
                          target="_blank"
                          rel="noreferrer noopener"
                          title={title}
                        >
                          {title}
                        </a>
                        <div className="library-row-meta">
                          <StatusBadge status={document.status} />
                          <span>{siteName(document.url)}</span>
                          <span aria-hidden>·</span>
                          <span>{formatDate(document._creationTime)}</span>
                        </div>
                        {document.note && (
                          <p className="library-row-note">{document.note}</p>
                        )}
                        {document.status === DocumentStatus.Failed && (
                          <div className="library-row-error">
                            <span style={{ flex: 1 }}>
                              {document.error ?? "The extraction failed."}
                            </span>
                            <button onClick={() => handleRetry(document._id)}>
                              <RotateCw size={13} /> Retry
                            </button>
                          </div>
                        )}
                      </div>
                      <button
                        className="library-row-delete"
                        onClick={() => handleDelete(document._id, title)}
                        aria-label={`Delete ${title}`}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {documents?.length === 0 && (
            <div className="library-empty">
              <BookOpen size={44} strokeWidth={1.5} style={{ margin: "0 auto" }} />
              <p>Your Library is empty</p>
              <p>Paste a link to an article. The app keeps its text for search.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Composer({
  duplicateId,
  onDuplicate,
  onOpenDuplicate,
}: Readonly<{
  duplicateId: DocumentId | null;
  onDuplicate: (id: DocumentId | null) => void;
  onOpenDuplicate: (id: DocumentId) => void;
}>) {
  const save = useMutation(api.documents.save);
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (showNote) noteRef.current?.focus();
  }, [showNote]);

  const handleSave = async () => {
    if (!url.trim() || saving) return;
    setSaving(true);
    setError(null);
    onDuplicate(null);
    try {
      const result = await save({ url, note: note || undefined });
      if (result.duplicate) {
        onDuplicate(result.documentId);
      } else {
        setUrl("");
        setNote("");
        setShowNote(false);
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
    <div>
      <div className="library-composer">
        <div className="library-composer-row">
          <Link2 size={18} className="library-composer-icon" />
          <input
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
          />
          <button
            className="library-save-button"
            onClick={handleSave}
            disabled={!url.trim() || saving}
          >
            {saving ? <Loader2 size={16} className="spin" /> : "Save"}
          </button>
        </div>
        {showNote && (
          <textarea
            ref={noteRef}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSave();
              if (e.key === "Escape") closeNote();
            }}
            placeholder="Why do you save this? (optional)"
            aria-label="Note"
            maxLength={MAX_NOTE_LENGTH}
            rows={2}
          />
        )}
      </div>
      <div className="library-composer-footer">
        {showNote ? (
          <button className="library-text-button" onClick={closeNote}>
            <X size={13} /> Remove note
          </button>
        ) : (
          <button className="library-text-button" onClick={() => setShowNote(true)}>
            <Plus size={13} /> Add a note
          </button>
        )}
      </div>

      {error && (
        <div className="library-message error" role="alert">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}
      {duplicateId && (
        <div className="library-message warning" role="status">
          <AlertTriangle size={16} />
          <span>This link is already in your Library.</span>
          <button onClick={() => onOpenDuplicate(duplicateId)}>Show it</button>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: Readonly<{ status: DocumentStatus }>) {
  // A ready Document is the normal case, so it shows no badge.
  if (status === DocumentStatus.Ready) return null;
  if (status === DocumentStatus.Pending) {
    return (
      <span className="library-status pending">
        <Loader2 size={11} className="spin" /> Extracting
      </span>
    );
  }
  return <span className="library-status failed">Failed</span>;
}

/** The host name of a link, without "www.". */
function siteName(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return link;
  }
}

function formatDate(timestamp: number): string {
  const date = new Date(timestamp);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** Convex adds a prefix to server errors. This keeps only the message. */
function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const match = /Uncaught Error: (.*?)(\n|$)/.exec(text);
  return match?.[1] ?? text;
}
