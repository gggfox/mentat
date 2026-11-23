import type React from "react";
import { Loader2, RotateCw, Trash2 } from "lucide-react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { DocumentStatus } from "../../../convex/library/document";
import { Button, IconButton } from "@/components/ui";
import { cx } from "@/components/ui/cx";
import { formatDate, siteName } from "./format";

export type LibraryDocument = FunctionReturnType<typeof api.documents.list>[number];

type DocumentRowProps = {
  document: LibraryDocument;
  highlighted: boolean;
  onRetry: () => void;
  onDelete: () => void;
  ref?: React.Ref<HTMLDivElement>;
};

/** One Document in the Library list. */
export function DocumentRow({
  document,
  highlighted,
  onRetry,
  onDelete,
  ref,
}: Readonly<DocumentRowProps>) {
  const title = document.title ?? document.url;
  const site = siteName(document.url);

  return (
    <div ref={ref} className={cx("library-row", highlighted && "highlight")}>
      <div className="library-row-icon" aria-hidden>
        {site.charAt(0)}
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
          <span>{site}</span>
          <span aria-hidden>·</span>
          <span>{formatDate(document._creationTime)}</span>
        </div>
        {document.note && <p className="library-row-note">{document.note}</p>}
        {document.status === DocumentStatus.Failed && (
          <div className="library-row-error">
            <span style={{ flex: 1 }}>
              {document.error ?? "The extraction failed."}
            </span>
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

function StatusBadge({ status }: Readonly<{ status: DocumentStatus }>) {
  // A ready Document is the normal case, so it shows no badge.
  if (status === DocumentStatus.Ready) return null;
  if (status === DocumentStatus.Pending) {
    return (
      <span className="library-status pending">
        <Loader2 size={11} className="spin" aria-hidden /> Extracting
      </span>
    );
  }
  return <span className="library-status failed">Failed</span>;
}
