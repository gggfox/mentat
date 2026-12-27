import { useState } from "react";
import { useMutation, usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { BOOKMARK_LIMITS } from "../../../convex/bookmarks/rules";
import { nowMs } from "../../../convex/lib/time";
import { Button, EmptyState } from "@/components/ui";
import { Archive, RotateCcw } from "@/components/ui/icons";
import { daysLeft } from "@/lib/archive";
import { bookmarkError, dateTime, folderLabel } from "@/lib/bookmarks";
import { Actor, ActorNote } from "./Actor";
import { BookmarkLink } from "./BookmarkRow";
import { ListSkeleton } from "./ListSkeleton";

const PAGE_SIZE = 50;

type ArchivedPage = FunctionReturnType<typeof api.bookmarks.queries.listArchived>["page"];

export type Archived = Omit<ArchivedPage[number], "id">;

export function ArchiveRow({ row, onRestore }: Readonly<{ row: Archived; onRestore: () => void }>) {
  const left = daysLeft(row.removeAt, nowMs());
  return (
    <li className="bm-row">
      <BookmarkLink url={row.url} title={row.title} />
      <p className="bm-meta">
        <span>{folderLabel(row.folder)}</span>
      </p>
      <p className="bm-event">
        Deleted by {row.archivedBy ? <Actor actor={row.archivedBy} /> : "an unknown actor"} on{" "}
        {dateTime(row.archivedAt)}
      </p>
      <p className="bm-meta">
        Removed forever on {dateTime(row.removeAt)} ({left === 1 ? "1 day left" : `${left} days left`})
      </p>
      <Button variant="secondary" size="sm" icon={RotateCcw} onClick={onRestore}>
        Restore
      </Button>
    </li>
  );
}

export function ArchiveList() {
  const { results, status, loadMore } = usePaginatedQuery(
    api.bookmarks.queries.listArchived,
    {},
    { initialNumItems: PAGE_SIZE },
  );
  const restore = useMutation(api.bookmarks.mutations.restore);
  const [error, setError] = useState<string | null>(null);

  if (status === "LoadingFirstPage") return <ListSkeleton />;
  if (results.length === 0 && status === "Exhausted") {
    return (
      <EmptyState icon={<Archive size={48} />} title="The Archive is empty">
        A deleted Bookmark comes here. It stays {BOOKMARK_LIMITS.archiveDays} days.
      </EmptyState>
    );
  }
  return (
    <>
      <ActorNote />
      {error && (
        <p className="bm-error" role="alert">
          {error}
        </p>
      )}
      <ul className="bm-list">
        {results.map((row) => (
          <ArchiveRow
            key={row.id}
            row={row}
            onRestore={() => {
              setError(null);
              void restore({ ids: [row.id] }).catch((e: unknown) => setError(bookmarkError(e)));
            }}
          />
        ))}
      </ul>
      {status === "CanLoadMore" && (
        <Button variant="ghost" size="sm" onClick={() => loadMore(PAGE_SIZE)}>
          Show more
        </Button>
      )}
    </>
  );
}
