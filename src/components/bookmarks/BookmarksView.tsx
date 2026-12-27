import { useEffect, useState } from "react";
import { usePaginatedQuery, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { BOOKMARK_LIMITS } from "../../../convex/bookmarks/rules";
import { Button, EmptyState, ExpandButton, Expander, Input } from "@/components/ui";
import { BookOpen, ExternalLink, FileUp, Plus, Search } from "@/components/ui/icons";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { AddBookmark } from "./AddBookmark";
import { BarButton } from "./BarButton";
import { BookmarkList, useBookmarkRemoval, type BookmarkRemoval } from "./BookmarkList";
import { FolderNav, type FolderChoice } from "./FolderNav";
import { ImportPanel } from "./ImportPanel";
import { ListSkeleton } from "./ListSkeleton";
import { useFolders, type Folders } from "./useFolders";

const PAGE_SIZE = 50;
const SEARCH_DELAY_MS = 250;
const ADD_ID = "bookmark-add";
const IMPORT_ID = "bookmark-import";
const BAR_ID = "bookmark-bar-button";

type Filter = { folder: FolderChoice; tag: string | null };

type ResultsProps = { filter: Filter; folders: Folders; removal: BookmarkRemoval };

function filterArgs({ folder, tag }: Filter) {
  return {
    ...(folder === null ? {} : { folder, includeSubfolders: folder.length > 0 }),
    ...(tag === null ? {} : { tag }),
  };
}

function NoMatch() {
  return (
    <EmptyState icon={<BookOpen size={48} />} title="No Bookmarks here">
      Change the folder, the Tag or the search. To start, add a Bookmark or import the export file of a browser.
    </EmptyState>
  );
}

function BrowseResults({ filter, folders, removal }: Readonly<ResultsProps>) {
  const { results, status, loadMore } = usePaginatedQuery(api.bookmarks.queries.list, filterArgs(filter), {
    initialNumItems: PAGE_SIZE,
  });
  if (status === "LoadingFirstPage") return <ListSkeleton />;
  return (
    <>
      <BookmarkList bookmarks={results} folders={folders} removal={removal} />
      {results.length === 0 && status === "Exhausted" && <NoMatch />}
      {status === "CanLoadMore" && (
        <Button variant="ghost" size="sm" onClick={() => loadMore(PAGE_SIZE)}>
          Show more
        </Button>
      )}
    </>
  );
}

function SearchResults({ filter, folders, removal, text }: Readonly<ResultsProps & { text: string }>) {
  const result = useQuery(api.bookmarks.queries.search, {
    text,
    limit: BOOKMARK_LIMITS.searchResults,
    ...filterArgs(filter),
  });
  if (result === undefined) return <ListSkeleton />;
  return (
    <>
      <BookmarkList bookmarks={result.bookmarks} folders={folders} removal={removal} />
      {result.bookmarks.length === 0 && <NoMatch />}
      {result.more && <p className="bm-note">There are more results. Type more words to make the search narrower.</p>}
    </>
  );
}

function useDelayed(value: string): string {
  const [delayed, setDelayed] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(value), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return delayed;
}

function Tools({ folders, folder }: Readonly<{ folders: Folders; folder: string[] }>) {
  const [open, setOpen] = useState<"add" | "import" | "bar" | null>(null);
  return (
    <div className="bm-tool-area">
      <div className="bm-tools">
        <ExpandButton
          controls={ADD_ID}
          open={open === "add"}
          onToggle={() => setOpen(open === "add" ? null : "add")}
          icon={Plus}
          variant="primary"
          fullWidth
        >
          Add
        </ExpandButton>
        <ExpandButton
          controls={IMPORT_ID}
          open={open === "import"}
          onToggle={() => setOpen(open === "import" ? null : "import")}
          icon={FileUp}
          fullWidth
        >
          Import
        </ExpandButton>
        <ExpandButton
          controls={BAR_ID}
          open={open === "bar"}
          onToggle={() => setOpen(open === "bar" ? null : "bar")}
          icon={ExternalLink}
          fullWidth
        >
          Bar button
        </ExpandButton>
      </div>
      <Expander id={ADD_ID} open={open === "add"} label="Add a Bookmark">
        <AddBookmark folders={folders} folder={folder} />
      </Expander>
      <Expander id={IMPORT_ID} open={open === "import"} label="Import bookmarks">
        <ImportPanel />
      </Expander>
      <Expander id={BAR_ID} open={open === "bar"} label="Save to Mentat button">
        <BarButton />
      </Expander>
    </div>
  );
}

export function BookmarksView() {
  const [folder, setFolder] = useState<FolderChoice>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [text, setText] = useState("");
  const search = useDelayed(text.trim());
  const folders = useFolders();
  const tags = useQuery(api.tags.list);
  const removal = useBookmarkRemoval();
  const wide = useMediaQuery("(min-width: 900px)");
  const results = { filter: { folder, tag }, folders, removal };
  const nav = <FolderNav folders={folders} value={folder} wide={wide} onChange={setFolder} />;

  return (
    <div className="bm-layout">
      {wide && nav}
      <div className="bm-main">
        <Tools folders={folders} folder={folder ?? []} />
        <Input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Search titles and links"
          aria-label="Search Bookmarks"
          leading={<Search size={18} aria-hidden />}
        />
        <div className="bm-filters">
          {!wide && nav}
          <select
            className="bm-select"
            aria-label="Filter by Tag"
            value={tag ?? ""}
            onChange={(event) => setTag(event.target.value || null)}
          >
            <option value="">All Tags</option>
            {tags?.map((entry) => (
              <option key={entry._id} value={entry.name}>
                {entry.name}
              </option>
            ))}
          </select>
        </div>
        {search ? <SearchResults {...results} text={search} /> : <BrowseResults {...results} />}
      </div>
    </div>
  );
}
