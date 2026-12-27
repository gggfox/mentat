import { usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { Button, EmptyState } from "@/components/ui";
import { BookOpen } from "@/components/ui/icons";
import { siteName } from "@/components/library/format";
import { ACTION_LABELS, dateTime, folderChange, importSummary } from "@/lib/bookmarks";
import { Actor, ActorNote } from "./Actor";
import { BookmarkLink } from "./BookmarkRow";
import { ListSkeleton } from "./ListSkeleton";

const PAGE_SIZE = 50;

type Entry = FunctionReturnType<typeof api.bookmarks.history.list>["page"][number];

export type HistoryRowData = Omit<Entry, "id">;

export function HistoryRow({ entry }: Readonly<{ entry: HistoryRowData }>) {
  const folders = folderChange(entry.folderBefore, entry.folderAfter);
  return (
    <li className="bm-row">
      <p className="bm-event">
        <Actor actor={entry.actor} /> <strong>{ACTION_LABELS[entry.action]}</strong>
        <span className="bm-time">{dateTime(entry.at)}</span>
      </p>
      {entry.url !== null && <BookmarkLink url={entry.url} title={entry.title ?? entry.url} />}
      <p className="bm-meta">
        {entry.url !== null && <span>{siteName(entry.url)}</span>}
        {folders && <span>{folders}</span>}
        {entry.importCounts && <span>{importSummary(entry.importCounts)}</span>}
      </p>
    </li>
  );
}

export function HistoryList() {
  const { results, status, loadMore } = usePaginatedQuery(
    api.bookmarks.history.list,
    {},
    { initialNumItems: PAGE_SIZE },
  );

  if (status === "LoadingFirstPage") return <ListSkeleton />;
  if (results.length === 0 && status === "Exhausted") {
    return (
      <EmptyState icon={<BookOpen size={48} />} title="No history yet">
        Each change of a Bookmark shows here, with who did it.
      </EmptyState>
    );
  }
  return (
    <>
      <ActorNote />
      <ul className="bm-list">
        {results.map((entry) => (
          <HistoryRow key={entry.id} entry={entry} />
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
