import type React from "react";
import { useState } from "react";
import { useMutation } from "convex/react";
import { ExternalLink, GraduationCap, Loader2, Pencil, RotateCw, Sparkles, Trash2 } from "@/components/ui/icons";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { DocumentKind, DocumentStatus, ProgressStage } from "../../../convex/library/document";
import { MediaJobStatus } from "../../../convex/library/media";
import { BLOCKED_PLATFORM_LABEL } from "../../../convex/library/linkKind";
import { Button, IconButton, useDialog } from "@/components/ui";
import { cx } from "@/components/ui/cx";
import { DiagramCode } from "./DiagramCode";
import { FactProposals } from "./FactProposals";
import { errorMessage, formatDate, siteName } from "./format";
import { TagEditor } from "./TagEditor";

export type LibraryDocument = FunctionReturnType<typeof api.documents.list>[number];

function documentSite(document: LibraryDocument): string {
  if (document.kind === DocumentKind.Pdf) return "PDF";
  if (document.kind === DocumentKind.Epub) return "Book";
  if (document.kind === DocumentKind.Written) return "Note";
  return siteName(document.url);
}

type DocumentRowProps = {
  document: LibraryDocument;
  selected: boolean;
  highlighted: boolean;
  onSelect: () => void;
  children?: React.ReactNode;
  ref?: React.Ref<HTMLDivElement>;
};

/** One Document in the Library list. Select it to open its details. */
export function DocumentRow({ document, selected, highlighted, onSelect, children, ref }: Readonly<DocumentRowProps>) {
  const title = document.title ?? document.url;
  const site = documentSite(document);
  return (
    <div ref={ref} className={cx("library-row", selected && "selected", highlighted && "highlight")}>
      <button type="button" className="library-row-hit" aria-pressed={selected} onClick={onSelect}>
        <span className="library-row-title">{title}</span>
        <span className="library-row-meta">
          <StatusBadge
            status={document.status}
            progress={document.progress}
            kind={document.kind}
            mediaJob={document.mediaJob}
          />
          {document.tags[0] && <b>{document.tags[0].name}</b>}
          <span>{document.platform ? BLOCKED_PLATFORM_LABEL[document.platform] : site}</span>
          <span>{formatDate(document._creationTime)}</span>
        </span>
      </button>
      {children}
    </div>
  );
}

type DocumentDetailProps = {
  document: LibraryDocument;
  allTags: readonly string[];
  onSelectTag: (tagId: Id<"tags">) => void;
  onRetry: () => void;
  onDelete: () => void;
  onEditNote: () => void;
};

export function DocumentDetail({
  document,
  allTags,
  onSelectTag,
  onRetry,
  onDelete,
  onEditNote,
}: Readonly<DocumentDetailProps>) {
  const title = document.title ?? document.url;
  const isWritten = document.kind === DocumentKind.Written;
  const hasLink = document.kind !== DocumentKind.Pdf && document.kind !== DocumentKind.Epub && !isWritten;
  const suggestTags = useMutation(api.documents.suggestTags);
  const refresh = useMutation(api.documents.refresh);
  const dialog = useDialog();
  const [editing, setEditing] = useState(false);
  const [showProposals, setShowProposals] = useState(false);

  const handleSuggest = async () => {
    try {
      await suggestTags({ id: document._id });
    } catch (e) {
      await dialog.notice({ title: "No Tags were suggested", message: errorMessage(e) });
    }
  };

  const handleRefresh = async () => {
    try {
      await refresh({ id: document._id });
    } catch (e) {
      await dialog.notice({ title: "The refresh failed", message: errorMessage(e) });
    }
  };

  return (
    <div className="library-detail">
      <h2 className="library-detail-title">{title}</h2>
      <div className="library-detail-actions">
        {hasLink && (
          <a className="library-open" href={document.url} target="_blank" rel="noreferrer noopener">
            <ExternalLink size={16} aria-hidden /> Open
          </a>
        )}
        {isWritten && (
          <Button variant="outline" size="sm" icon={Pencil} onClick={onEditNote}>
            Edit note
          </Button>
        )}
        <IconButton icon={Trash2} label={`Delete ${title}`} tone="danger" size={17} onClick={onDelete} />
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
            <IconButton icon={Pencil} label={`Edit the Tags of ${title}`} size={14} onClick={() => setEditing(true)} />
          )}
          {document.status !== DocumentStatus.Failed && (
            <IconButton
              icon={Sparkles}
              label={`Ask the LLM for the Tags of ${title}`}
              size={14}
              tone="accent"
              onClick={handleSuggest}
            />
          )}
          {document.status === DocumentStatus.Ready && document.kind === DocumentKind.WebPage && (
            <IconButton
              icon={RotateCw}
              label={`Get ${title} again and update its Chunks if the text changed`}
              size={14}
              tone="accent"
              onClick={handleRefresh}
            />
          )}
          {document.status === DocumentStatus.Ready && (
            <IconButton
              icon={GraduationCap}
              label={showProposals ? `Hide the Fact proposals of ${title}` : `Make Facts from ${title}`}
              size={14}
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
          <span className="library-row-error-text">{document.error ?? "The extraction failed."}</span>
          {document.progress?.stage !== ProgressStage.Uploading && (
            <Button variant="link" size="sm" icon={RotateCw} onClick={onRetry}>
              Retry
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function progressLabel(progress: LibraryDocument["progress"], kind: DocumentKind): string {
  if (!progress) return "Extracting";
  if (progress.stage === ProgressStage.Reading)
    return kind === DocumentKind.Epub ? "Reading the book" : "Reading the PDF";
  if (progress.stage === ProgressStage.Uploading) return `Uploading ${progress.done} of ${progress.total} pictures`;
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
  kind,
  mediaJob,
}: Readonly<Pick<LibraryDocument, "status" | "progress" | "kind" | "mediaJob">>) {
  // A ready Document is the normal case, so it shows no badge.
  if (status === DocumentStatus.Ready) return null;
  if (status === DocumentStatus.Pending) {
    return (
      <span className="library-status pending">
        <Loader2 size={11} className="spin" aria-hidden /> {mediaJobLabel(mediaJob) ?? progressLabel(progress, kind)}
      </span>
    );
  }
  return <span className="library-status failed">Failed</span>;
}
