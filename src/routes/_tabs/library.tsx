import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import {
  AlertTriangle,
  BookOpen,
  ExternalLink,
  Loader2,
  RotateCw,
  Trash2,
} from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  DocumentStatus,
  MAX_NOTE_LENGTH,
} from "../../../convex/library/document";
import { EmptyState } from "@/components/EmptyState";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useTheme } from "@/context/ThemeContext";
import { Role, useRole } from "@/hooks/useRole";
import { isImeComposing } from "@/utils/isImeComposing";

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
  const { colors } = useTheme();
  const documents = useQuery(api.documents.list);
  const save = useMutation(api.documents.save);
  const retry = useMutation(api.documents.retry);
  const remove = useMutation(api.documents.remove);

  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateId, setDuplicateId] = useState<DocumentId | null>(null);
  const [highlightId, setHighlightId] = useState<DocumentId | null>(null);
  const itemRefs = useRef(new Map<DocumentId, HTMLDivElement>());

  useEffect(() => {
    if (!highlightId) return;
    itemRefs.current
      .get(highlightId)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = setTimeout(() => setHighlightId(null), 2000);
    return () => clearTimeout(timer);
  }, [highlightId]);

  const handleSave = async () => {
    if (!url.trim() || saving) return;
    setSaving(true);
    setError(null);
    setDuplicateId(null);
    try {
      const result = await save({ url, note: note || undefined });
      if (result.duplicate) {
        setDuplicateId(result.documentId);
      } else {
        setUrl("");
        setNote("");
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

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
      <ScreenHeader title="Library" subtitle="Save web pages to search later" />
      <div className="scroll-area" style={{ padding: 16, paddingBottom: 100 }}>
        <div className="card" style={{ padding: 16, marginBottom: 16 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <input
              className="input"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !isImeComposing(e)) handleSave();
              }}
              placeholder="Paste a link"
              inputMode="url"
              aria-label="Link"
            />
            <textarea
              className="input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note (optional)"
              aria-label="Note"
              maxLength={MAX_NOTE_LENGTH}
              rows={2}
              style={{ resize: "vertical", fontFamily: "inherit" }}
            />
            <button
              onClick={handleSave}
              disabled={!url.trim() || saving}
              style={{
                background: url.trim() ? colors.accent : colors.disabled,
                color: colors.iconOnAccent,
                borderRadius: 10,
                padding: "12px 16px",
                fontWeight: 700,
              }}
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>

          {error && (
            <p role="alert" style={{ color: "#ef4444", marginTop: 10, fontSize: 14 }}>
              {error}
            </p>
          )}
          {duplicateId && (
            <div
              role="status"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginTop: 10,
                padding: 10,
                borderRadius: 8,
                background: "#f59e0b22",
                fontSize: 14,
              }}
            >
              <AlertTriangle size={18} color="#f59e0b" />
              <span style={{ flex: 1 }}>This link is already in the Library.</span>
              <button
                onClick={() => setHighlightId(duplicateId)}
                style={{ color: colors.accent, fontWeight: 700 }}
              >
                Open
              </button>
            </div>
          )}
        </div>

        {documents?.length === 0 && (
          <EmptyState
            icon={BookOpen}
            title="No Documents yet"
            subtitle="Paste a link above to save your first web page."
          />
        )}

        {documents?.map((document) => {
          const title = document.title ?? document.url;
          return (
            <div
              key={document._id}
              ref={(element) => {
                if (element) itemRefs.current.set(document._id, element);
                else itemRefs.current.delete(document._id);
              }}
              className="card"
              style={{
                padding: 14,
                marginBottom: 10,
                outline:
                  highlightId === document._id
                    ? `2px solid ${colors.accent}`
                    : "none",
                transition: "outline-color 0.3s",
              }}
            >
              <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <a
                    href={document.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      fontWeight: 700,
                      color: colors.text,
                      overflowWrap: "anywhere",
                    }}
                  >
                    {title}
                    <ExternalLink size={14} color={colors.textTertiary} style={{ flexShrink: 0 }} />
                  </a>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      marginTop: 6,
                      fontSize: 13,
                      color: colors.textSecondary,
                    }}
                  >
                    <StatusBadge status={document.status} />
                    <span>{formatDate(document._creationTime)}</span>
                  </div>
                  {document.note && (
                    <p style={{ marginTop: 8, fontSize: 14, color: colors.textTertiary }}>
                      {document.note}
                    </p>
                  )}
                  {document.status === DocumentStatus.Failed && (
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
                      <p style={{ flex: 1, fontSize: 13, color: "#ef4444" }}>
                        {document.error ?? "The extraction failed."}
                      </p>
                      <button
                        onClick={() => handleRetry(document._id)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 4,
                          color: colors.accent,
                          fontWeight: 700,
                          fontSize: 14,
                        }}
                      >
                        <RotateCw size={14} /> Retry
                      </button>
                    </div>
                  )}
                </div>
                <button
                  onClick={() => handleDelete(document._id, title)}
                  style={{ display: "flex", padding: 4 }}
                  aria-label="Delete Document"
                >
                  <Trash2 size={18} color={colors.textTertiary} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const STATUS_STYLE: Record<DocumentStatus, { label: string; color: string }> = {
  [DocumentStatus.Pending]: { label: "Extracting", color: "#f59e0b" },
  [DocumentStatus.Ready]: { label: "Ready", color: "#22c55e" },
  [DocumentStatus.Failed]: { label: "Failed", color: "#ef4444" },
};

function StatusBadge({ status }: Readonly<{ status: DocumentStatus }>) {
  const { label, color } = STATUS_STYLE[status];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "2px 8px",
        borderRadius: 999,
        background: color + "22",
        color,
        fontWeight: 600,
        fontSize: 12,
      }}
    >
      {status === DocumentStatus.Pending && (
        <Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} />
      )}
      {label}
    </span>
  );
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Convex adds a prefix to server errors. This keeps only the message. */
function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const match = /Uncaught Error: (.*?)(\n|$)/.exec(text);
  return match?.[1] ?? text;
}
