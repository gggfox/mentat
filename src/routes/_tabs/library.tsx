import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { BookOpen, NotebookPen } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Composer } from "@/components/library/Composer";
import { DocumentDetail, DocumentRow } from "@/components/library/DocumentRow";
import { PdfUpload } from "@/components/library/PdfUpload";
import { SearchPanel } from "@/components/library/SearchPanel";
import { TagMergePanel } from "@/components/library/TagMergePanel";
import { UsagePanel } from "@/components/library/UsagePanel";
import { WrittenEditor } from "@/components/library/WrittenEditor";
import { Button, Panel } from "@/components/ui";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { errorMessage } from "@/components/library/format";
import { Role, useRole } from "@/hooks/useRole";
import "@/components/library/library.css";

export const Route = createFileRoute("/_tabs/library")({
  component: LibraryScreen,
});

type DocumentId = Id<"documents">;

const WIDE_QUERY = "(min-width: 1100px)";

function LibraryScreen() {
  const role = useRole();
  if (role === undefined) return null;
  if (role !== Role.Admin) {
    return (
      <div className="screen">
        <ScreenHeader title="Library" />
        <div className="scroll-area">
          <div className="library-column">
            <Panel className="library-empty" role="alert">
              <BookOpen size={44} strokeWidth={1.5} aria-hidden />
              <p>No access</p>
              <p>Only an admin can use the Library.</p>
            </Panel>
          </div>
        </div>
      </div>
    );
  }
  return <Library />;
}

function Library() {
  const [tagFilter, setTagFilter] = useState<Id<"tags"> | null>(null);
  const documents = useQuery(api.documents.list, tagFilter ? { tagId: tagFilter } : {});
  const tags = useQuery(api.tags.list);
  const tagNames = tags?.map((tag) => tag.name) ?? [];
  const remove = useMutation(api.documents.remove);
  const retry = useMutation(api.documents.retry);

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

  const showDuplicate = (id: DocumentId) => {
    setHighlightId(id);
    setSelectedId(id);
  };

  const selected = documents?.find((document) => document._id === selectedId) ?? (wide ? documents?.[0] : undefined);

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

  return (
    <div className="screen">
      <ScreenHeader title="Library" />
      <div className="scroll-area">
        <div className="library-layout">
          <div className="library-main">
            <Composer duplicateId={duplicateId} onDuplicate={setDuplicateId} onShowDuplicate={showDuplicate} />
            <PdfUpload onShowDuplicate={showDuplicate} />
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
                <div className="library-list-header">
                  <span>Documents</span>
                  <select
                    className="library-tag-select"
                    aria-label="Filter by Tag"
                    value={tagFilter ?? ""}
                    onChange={(event) => setTagFilter((event.target.value || null) as Id<"tags"> | null)}
                  >
                    <option value="">All Tags</option>
                    {tags?.map((tag) => (
                      <option key={tag._id} value={tag._id}>
                        {tag.name}
                      </option>
                    ))}
                  </select>
                  <span>{documents.length}</span>
                </div>
                <div className="library-list">
                  {documents.map((document) => {
                    const isSelected = selected?._id === document._id;
                    return (
                      <DocumentRow
                        key={document._id}
                        ref={(element) => {
                          if (element) rowRefs.current.set(document._id, element);
                          else rowRefs.current.delete(document._id);
                        }}
                        document={document}
                        selected={isSelected}
                        highlighted={highlightId === document._id}
                        onSelect={() => setSelectedId(isSelected && !wide ? null : document._id)}
                      >
                        {isSelected && !wide && <div className="library-inline">{detail(document)}</div>}
                      </DocumentRow>
                    );
                  })}
                </div>
              </>
            )}

            {documents?.length === 0 && !tagFilter && <EmptyLibrary />}

            {tags && <TagMergePanel tags={tags} />}
            <UsagePanel />
          </div>

          {wide && documents && documents.length > 0 && (
            <aside className="library-side" aria-label="Document details">
              <Panel className="library-side-panel">{selected && detail(selected)}</Panel>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}

function EmptyLibrary() {
  return (
    <Panel className="library-empty">
      <BookOpen size={44} strokeWidth={1.5} aria-hidden />
      <p>Your Library is empty</p>
      <p>Paste a link to an article. The app keeps its text for search.</p>
    </Panel>
  );
}
