import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { BookOpen, NotebookPen } from "@/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Composer } from "@/components/library/Composer";
import { DocumentDetail, DocumentRow } from "@/components/library/DocumentRow";
import { EpubUpload } from "@/components/library/EpubUpload";
import { PdfUpload } from "@/components/library/PdfUpload";
import { SearchPanel } from "@/components/library/SearchPanel";
import { TagMergePanel } from "@/components/library/TagMergePanel";
import { UsagePanel } from "@/components/library/UsagePanel";
import { WrittenEditor } from "@/components/library/WrittenEditor";
import { Button, EmptyState, Page, Panel, Skeleton, SkeletonGroup, useDialog } from "@/components/ui";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { errorMessage } from "@/components/library/format";
import { Role, useRole } from "@/hooks/useRole";
import "@/components/library/library.css";

export const Route = createFileRoute("/_tabs/library")({
  validateSearch: (search: Record<string, unknown>): { document?: string } =>
    typeof search["document"] === "string" ? { document: search["document"] } : {},
  component: LibraryScreen,
});

type DocumentId = Id<"documents">;

const WIDE_QUERY = "(min-width: 1100px)";

function LibraryScreen() {
  const role = useRole();
  if (role === undefined) {
    return (
      <Page title="Library" width="wide">
        <DocumentListSkeleton />
      </Page>
    );
  }
  if (role !== Role.Admin) {
    return (
      <Page title="Library" width="wide">
        <EmptyState icon={<BookOpen size={48} />} title="No access" framed role="alert">
          Only an admin can use the Library.
        </EmptyState>
      </Page>
    );
  }
  return <Library />;
}

function useShowFromSearch(documents: readonly { _id: DocumentId }[] | undefined, show: (id: DocumentId) => void) {
  const { document: wanted } = Route.useSearch();
  const shown = useRef<string | null>(null);
  const found = documents?.find((document) => document._id === wanted)?._id;

  useEffect(() => {
    if (!found || shown.current === found) return;
    shown.current = found;
    show(found);
  }, [found, show]);
}

function useDocumentActions(onDeleted: (id: DocumentId) => void) {
  const remove = useMutation(api.documents.remove);
  const retry = useMutation(api.documents.retry);
  const dialog = useDialog();

  const handleRetry = async (id: DocumentId) => {
    try {
      await retry({ id });
    } catch (e) {
      await dialog.notice({ title: "The retry failed", message: errorMessage(e) });
    }
  };

  const handleDelete = async (id: DocumentId, title: string) => {
    const ok = await dialog.confirm({
      title: "Delete this Document?",
      message: `"${title}" is removed from the Library.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await remove({ id });
      onDeleted(id);
    } catch (e) {
      await dialog.notice({ title: "The delete failed", message: errorMessage(e) });
    }
  };

  return { handleRetry, handleDelete };
}

function Library() {
  const [tagFilter, setTagFilter] = useState<Id<"tags"> | null>(null);
  const documents = useQuery(api.documents.list, tagFilter ? { tagId: tagFilter } : {});
  const tags = useQuery(api.tags.list);
  const tagNames = tags?.map((tag) => tag.name) ?? [];

  const [duplicateId, setDuplicateId] = useState<DocumentId | null>(null);
  const [writing, setWriting] = useState<{ id: DocumentId | null } | null>(null);
  const [highlightId, setHighlightId] = useState<DocumentId | null>(null);
  const [selectedId, setSelectedId] = useState<DocumentId | null>(null);
  const wide = useMediaQuery(WIDE_QUERY);
  const rowRefs = useRef(new Map<DocumentId, HTMLDivElement>());

  useEffect(() => {
    if (!highlightId) return;
    rowRefs.current.get(highlightId)?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = setTimeout(() => setHighlightId(null), 2500);
    return () => clearTimeout(timer);
  }, [highlightId]);

  const showDuplicate = useCallback((id: DocumentId) => {
    setHighlightId(id);
    setSelectedId(id);
  }, []);

  useShowFromSearch(documents, showDuplicate);

  const selected = documents?.find((document) => document._id === selectedId) ?? (wide ? documents?.[0] : undefined);

  const { handleRetry, handleDelete } = useDocumentActions((id) => {
    if (duplicateId === id) setDuplicateId(null);
  });

  const detail = (document: NonNullable<typeof selected>) => (
    <DocumentDetail
      document={document}
      allTags={tagNames}
      onSelectTag={setTagFilter}
      onRetry={() => handleRetry(document._id)}
      onEditNote={() => setWriting({ id: document._id })}
      onDelete={() => handleDelete(document._id, document.title ?? document.url)}
    />
  );

  const isEmpty = documents?.length === 0 && !tagFilter;
  const secondary = (
    <>
      {tags && <TagMergePanel tags={tags} />}
      <UsagePanel />
    </>
  );

  return (
    <Page title="Library" width="wide">
      <div className="library-layout">
        <div className="library-main">
          <Composer duplicateId={duplicateId} onDuplicate={setDuplicateId} onShowDuplicate={showDuplicate} />
          <PdfUpload onShowDuplicate={showDuplicate} />
          <EpubUpload onShowDuplicate={showDuplicate} />
          {writing ? (
            <WrittenEditor documentId={writing.id} onClose={() => setWriting(null)} />
          ) : (
            <Button variant="outline" icon={NotebookPen} onClick={() => setWriting({ id: null })}>
              Write a note
            </Button>
          )}

          <SearchPanel />

          {documents && (documents.length > 0 || tagFilter) && (
            <>
              <DocumentListHeader
                tags={tags}
                tagFilter={tagFilter}
                onTagFilter={setTagFilter}
                count={documents.length}
              />
              <DocumentList
                documents={documents}
                selectedId={selected?._id}
                highlightId={highlightId}
                inlineDetail={!wide}
                rowRefs={rowRefs.current}
                onSelect={(id, isSelected) => setSelectedId(isSelected && !wide ? null : id)}
                renderDetail={detail}
              />
            </>
          )}

          {documents === undefined && <DocumentListSkeleton />}
          {!wide && isEmpty && <EmptyLibrary />}
          {!wide && secondary}
        </div>

        {wide && (
          <LibraryAside
            detail={selected && detail(selected)}
            hasDocuments={Boolean(documents?.length)}
            isEmpty={isEmpty}
          >
            {secondary}
          </LibraryAside>
        )}
      </div>
    </Page>
  );
}

type LibraryDocument = NonNullable<FunctionReturnType<typeof api.documents.list>>[number];

type DocumentListProps = {
  documents: LibraryDocument[];
  selectedId: DocumentId | undefined;
  highlightId: DocumentId | null;
  inlineDetail: boolean;
  rowRefs: Map<DocumentId, HTMLDivElement>;
  onSelect: (id: DocumentId, isSelected: boolean) => void;
  renderDetail: (document: LibraryDocument) => ReactNode;
};

function DocumentList({
  documents,
  selectedId,
  highlightId,
  inlineDetail,
  rowRefs,
  onSelect,
  renderDetail,
}: Readonly<DocumentListProps>) {
  return (
    <div className="library-list">
      {documents.map((document) => {
        const isSelected = selectedId === document._id;
        return (
          <DocumentRow
            key={document._id}
            ref={(element) => {
              if (element) rowRefs.set(document._id, element);
              else rowRefs.delete(document._id);
            }}
            document={document}
            selected={isSelected}
            highlighted={highlightId === document._id}
            onSelect={() => onSelect(document._id, isSelected)}
          >
            {isSelected && inlineDetail && <div className="library-inline">{renderDetail(document)}</div>}
          </DocumentRow>
        );
      })}
    </div>
  );
}

type LibraryAsideProps = {
  detail: ReactNode;
  hasDocuments: boolean;
  isEmpty: boolean;
  children: ReactNode;
};

function LibraryAside({ detail, hasDocuments, isEmpty, children }: Readonly<LibraryAsideProps>) {
  return (
    <aside className="library-side" aria-label="Document details">
      {hasDocuments && <Panel className="library-side-panel">{detail}</Panel>}
      {isEmpty && <EmptyLibrary />}
      {children}
    </aside>
  );
}

type DocumentListHeaderProps = {
  tags: { _id: Id<"tags">; name: string }[] | undefined;
  tagFilter: Id<"tags"> | null;
  onTagFilter: (tagId: Id<"tags"> | null) => void;
  count: number;
};

function DocumentListHeader({ tags, tagFilter, onTagFilter, count }: Readonly<DocumentListHeaderProps>) {
  return (
    <div className="library-list-header">
      <span>Documents</span>
      <select
        className="library-tag-select"
        aria-label="Filter by Tag"
        value={tagFilter ?? ""}
        onChange={(event) => onTagFilter(tags?.find((tag) => tag._id === event.target.value)?._id ?? null)}
      >
        <option value="">All Tags</option>
        {tags?.map((tag) => (
          <option key={tag._id} value={tag._id}>
            {tag.name}
          </option>
        ))}
      </select>
      <span>{count}</span>
    </div>
  );
}

function DocumentListSkeleton() {
  return (
    <SkeletonGroup label="Loading the Documents" className="library-list">
      {[0, 1, 2].map((row) => (
        <div key={row} className="library-row-skeleton">
          <Skeleton width="60%" height="1.1em" />
          <Skeleton width="35%" />
        </div>
      ))}
    </SkeletonGroup>
  );
}

function EmptyLibrary() {
  return (
    <EmptyState icon={<BookOpen size={48} />} title="Your Library is empty" framed>
      Paste a link to an article. The app keeps its text for search.
    </EmptyState>
  );
}
