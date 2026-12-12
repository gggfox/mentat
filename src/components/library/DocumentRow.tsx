import type React from "react";
import { useState } from "react";
import { useMutation } from "convex/react";
import { GraduationCap, Loader2, Pencil, RotateCw, Sparkles, Trash2 } from "lucide-react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { DocumentKind, DocumentStatus, ProgressStage } from "../../../convex/library/document";
import { MediaJobStatus } from "../../../convex/library/media";
import { BLOCKED_PLATFORM_LABEL } from "../../../convex/library/linkKind";
import { Button, IconButton } from "@/components/ui";
import { cx } from "@/components/ui/cx";
import { DiagramCode } from "./DiagramCode";
import { FactProposals } from "./FactProposals";
import { errorMessage, formatDate, siteName } from "./format";
import { TagEditor } from "./TagEditor";

export type LibraryDocument = FunctionReturnType<typeof api.documents.list>[number];

type DocumentRowProps = {
  document: LibraryDocument;
  highlighted: boolean;
  allTags: readonly string[];
  onSelectTag: (tagId: Id<"tags">) => void;
  onRetry: () => void;
  onDelete: () => void;
  onEditNote: () => void;
  ref?: React.Ref<HTMLDivElement>;
};

/** One Document in the Library list. */
export function DocumentRow({
  document,
  highlighted,
  allTags,
  onSelectTag,
  onRetry,
  onDelete,
  onEditNote,
  ref,
}: Readonly<DocumentRowProps>) {
  const title = document.title ?? document.url;
  const isPdf = document.kind === DocumentKind.Pdf;
  const isWritten = document.kind === DocumentKind.Written;
  const site = isPdf ? "PDF" : isWritten ? "Note" : siteName(document.url);
  const suggestTags = useMutation(api.documents.suggestTags);
  const refresh = useMutation(api.documents.refresh);
  const [editing, setEditing] = useState(false);
  const [showProposals, setShowProposals] = useState(false);

  const handleSuggest = async () => {
    try {
      await suggestTags({ id: document._id });
    } catch (e) {
      alert(errorMessage(e));
    }
  };

  const handleRefresh = async () => {
    try {
      await refresh({ id: document._id });
    } catch (e) {
      alert(errorMessage(e));
    }
  };

  return (
    <div ref={ref} className={cx("library-row", highlighted && "highlight")}>
      <div className="library-row-icon" aria-hidden>
        {site.charAt(0)}
      </div>

      <div className="library-row-body">
        {isWritten ? (
          <button
            type="button"
            className="library-row-title library-row-title-button"
            title={`Edit ${title}`}
            onClick={onEditNote}
          >
            {title}
          </button>
        ) : isPdf ? (
          <span className="library-row-title" title={title}>
            {title}
          </span>
        ) : (
          <a className="library-row-title" href={document.url} target="_blank" rel="noreferrer noopener" title={title}>
            {title}
          </a>
        )}
        <div className="library-row-meta">
          <StatusBadge status={document.status} progress={document.progress} mediaJob={document.mediaJob} />
          <span>{document.platform ? BLOCKED_PLATFORM_LABEL[document.platform] : site}</span>
          <span aria-hidden>·</span>
          <span>{formatDate(document._creationTime)}</span>
        </div>
        {document.note && <p className="library-row-note">{document.note}</p>}
        {document.diagramUrl && <DiagramCode diagramUrl={document.diagramUrl} />}
        {editing ? (
          <TagEditor
            documentId={document._id}
            tags={document.tags.map((tag) => tag.name)}
            allTags={allTags}
            onClose={() => setEditing(false)}
          />
        ) : (
          <div className="library-row-tags">
            {document.tags.map((tag) => (
              <button
                key={tag._id}
                type="button"
                className="library-tag"
                title={`Show the Documents with ${tag.name}`}
                onClick={() => onSelectTag(tag._id)}
              >
                {tag.name}
              </button>
            ))}
            {document.tags.length > 0 && (
              <IconButton
                icon={Pencil}
                label={`Edit the Tags of ${title}`}
                size={13}
                onClick={() => setEditing(true)}
              />
            )}
            {document.status !== DocumentStatus.Failed && (
              <IconButton
                icon={Sparkles}
                label={`Ask the LLM for the Tags of ${title}`}
                size={13}
                tone="accent"
                onClick={handleSuggest}
              />
            )}
            {document.status === DocumentStatus.Ready && document.kind === DocumentKind.WebPage && (
              <IconButton
                icon={RotateCw}
                label={`Get ${title} again and update its Chunks if the text changed`}
                size={13}
                tone="accent"
                onClick={handleRefresh}
              />
            )}
            {document.status === DocumentStatus.Ready && (
              <IconButton
                icon={GraduationCap}
                label={showProposals ? `Hide the Fact proposals of ${title}` : `Make Facts from ${title}`}
                size={13}
                tone="accent"
                onClick={() => setShowProposals(!showProposals)}
              />
            )}
          </div>
        )}
        {showProposals && <FactProposals documentId={document._id} />}
        {document.status === DocumentStatus.Pending && document.mediaJob?.error && (
          <p className="library-row-note" role="status">
            The worker failed: {document.mediaJob.error} The Library uses the note and the preview.
          </p>
        )}
        {document.status === DocumentStatus.Failed && (
          <div className="library-row-error">
            <span style={{ flex: 1 }}>{document.error ?? "The extraction failed."}</span>
            <Button variant="link" size="sm" icon={RotateCw} onClick={onRetry}>
              Retry
            </Button>
          </div>
        )}
      </div>

      <IconButton
        icon={Trash2}
        label={`Delete ${title}`}
        tone="danger"
        size={17}
        className="library-row-delete"
        onClick={onDelete}
      />
    </div>
  );
}

function progressLabel(progress: LibraryDocument["progress"]): string {
  if (!progress) return "Extracting";
  if (progress.stage === ProgressStage.Reading) return "Reading the PDF";
  if (progress.stage === ProgressStage.Ocr) return `Reading scanned pages ${progress.done} of ${progress.total}`;
  const unit = progress.stage === ProgressStage.Extracting ? "pages" : "text parts";
  const verb = progress.stage === ProgressStage.Extracting ? "Extracting" : "Embedding";
  return `${verb} ${progress.done} of ${progress.total} ${unit}`;
}

function mediaJobLabel(mediaJob: LibraryDocument["mediaJob"]): string | null {
  if (mediaJob?.status === MediaJobStatus.Queued) return "Waiting for the worker";
  if (mediaJob?.status === MediaJobStatus.Claimed) return "Transcribing";
  return null;
}

function StatusBadge({
  status,
  progress,
  mediaJob,
}: Readonly<{ status: DocumentStatus; progress: LibraryDocument["progress"]; mediaJob: LibraryDocument["mediaJob"] }>) {
  // A ready Document is the normal case, so it shows no badge.
  if (status === DocumentStatus.Ready) return null;
  if (status === DocumentStatus.Pending) {
    return (
      <span className="library-status pending">
        <Loader2 size={11} className="spin" aria-hidden /> {mediaJobLabel(mediaJob) ?? progressLabel(progress)}
      </span>
    );
  }
  return <span className="library-status failed">Failed</span>;
}
