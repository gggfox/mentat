import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArchiveList } from "@/components/bookmarks/ArchiveList";
import { BookmarksView } from "@/components/bookmarks/BookmarksView";
import { HistoryList } from "@/components/bookmarks/HistoryList";
import { ListSkeleton } from "@/components/bookmarks/ListSkeleton";
import { Button, EmptyState, Page } from "@/components/ui";
import { BookOpen } from "@/components/ui/icons";
import { Role, useRole } from "@/hooks/useRole";
import "@/components/bookmarks/bookmarks.css";

export const Route = createFileRoute("/_tabs/bookmarks")({
  component: BookmarksScreen,
});

const VIEWS = [
  { id: "list", label: "List", View: BookmarksView },
  { id: "archive", label: "Archive", View: ArchiveList },
  { id: "history", label: "History", View: HistoryList },
] as const;

function Bookmarks() {
  const [chosen, setChosen] = useState<(typeof VIEWS)[number]["id"]>("list");
  const { View } = VIEWS.find((view) => view.id === chosen) ?? VIEWS[0];
  return (
    <>
      <fieldset className="bm-views">
        <legend className="sr-only">View</legend>
        {VIEWS.map((view) => (
          <Button
            key={view.id}
            size="sm"
            variant={view.id === chosen ? "primary" : "outline"}
            aria-pressed={view.id === chosen}
            onClick={() => setChosen(view.id)}
          >
            {view.label}
          </Button>
        ))}
      </fieldset>
      <View />
    </>
  );
}

function BookmarksScreen() {
  const role = useRole();
  return (
    <Page title="Bookmarks" width="wide">
      {role === undefined && <ListSkeleton />}
      {role === Role.Admin && <Bookmarks />}
      {role !== undefined && role !== Role.Admin && (
        <EmptyState icon={<BookOpen size={48} />} title="No access" framed role="alert">
          Only an admin can use Bookmarks.
        </EmptyState>
      )}
    </Page>
  );
}
