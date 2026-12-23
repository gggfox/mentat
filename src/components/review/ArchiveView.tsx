import { useState } from "react";
import { useMutation, usePaginatedQuery } from "convex/react";
import { Archive, RotateCcw, Trash2 } from "@/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { ARCHIVE_LIMITS } from "../../../convex/review/archive";
import { nowMs, toDate } from "../../../convex/lib/time";
import { MarkdownView } from "@/components/editor/MarkdownView";
import { Button, EmptyState, useDialog } from "@/components/ui";
import { errorMessage } from "@/components/library/format";
import { Role, useRole } from "@/hooks/useRole";
import { daysLeft } from "@/lib/archive";

type ArchiveRow = {
  id: Id<"facts">;
  front: string;
  reason: string;
  archivedBy: string;
  archivedAt: number;
  removeAt: number;
};

type RowProps = { row: ArchiveRow; isAdmin: boolean; onError: (message: string) => void };

function ArchiveItem({ row, isAdmin, onError }: Readonly<RowProps>) {
  const restore = useMutation(api.factArchive.restore);
  const deleteForever = useMutation(api.factArchive.deleteForever);
  const dialog = useDialog();
  const [busy, setBusy] = useState(false);
  const left = daysLeft(row.removeAt, nowMs());

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    const confirmed = await dialog.confirm({
      title: "Delete this Fact forever?",
      message: "This deletes the Fact with its Cards, Reviews and Tags. You cannot undo it.",
      confirmLabel: "Delete forever",
      danger: true,
    });
    if (confirmed) await run(() => deleteForever({ id: row.id }));
  };

  return (
    <li className="review-archive-row">
      <div className="review-archive-front">
        <MarkdownView source={row.front} />
      </div>
      <p className="review-archive-meta">
        {row.archivedBy || "Unknown client"} · {toDate(row.archivedAt).toLocaleDateString()} ·{" "}
        {left === 1 ? "1 day left" : `${left} days left`}
      </p>
      {row.reason && <p className="review-archive-reason">{row.reason}</p>}
      <div className="review-actions">
        <Button
          size="sm"
          variant="secondary"
          icon={RotateCcw}
          disabled={busy}
          onClick={() => void run(() => restore({ id: row.id }))}
        >
          Restore
        </Button>
        {isAdmin && (
          <Button size="sm" variant="danger" icon={Trash2} disabled={busy} onClick={() => void handleDelete()}>
            Delete forever
          </Button>
        )}
      </div>
    </li>
  );
}

export function ArchiveView() {
  const { results, status, loadMore } = usePaginatedQuery(
    api.factArchive.list,
    {},
    { initialNumItems: ARCHIVE_LIMITS.pageSize },
  );
  const isAdmin = useRole() === Role.Admin;
  const [error, setError] = useState<string | null>(null);

  if (status === "LoadingFirstPage") return <p className="review-archive-note">Loading the Archive…</p>;
  if (results.length === 0) {
    return (
      <EmptyState icon={<Archive size={56} />} title="The Archive is empty">
        A Fact that an agent deletes through MCP comes here. It stays {ARCHIVE_LIMITS.keepDays} days.
      </EmptyState>
    );
  }
  return (
    <div className="review-archive">
      {error && (
        <p className="review-error" role="alert">
          {error}
        </p>
      )}
      <ul className="review-archive-list">
        {results.map((row) => (
          <ArchiveItem key={row.id} row={row} isAdmin={isAdmin} onError={setError} />
        ))}
      </ul>
      {status === "CanLoadMore" && (
        <Button variant="ghost" size="sm" onClick={() => loadMore(ARCHIVE_LIMITS.pageSize)}>
          Show more
        </Button>
      )}
    </div>
  );
}
