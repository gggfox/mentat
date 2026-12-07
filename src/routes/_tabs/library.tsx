import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { BookOpen, NotebookPen } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { EmptyState } from "@/components/EmptyState";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Composer } from "@/components/library/Composer";
import { DocumentRow } from "@/components/library/DocumentRow";
import { PdfUpload } from "@/components/library/PdfUpload";
import { TagMergePanel } from "@/components/library/TagMergePanel";
import { UsagePanel } from "@/components/library/UsagePanel";
import { WrittenEditor } from "@/components/library/WrittenEditor";
import { Button } from "@/components/ui";
import { errorMessage } from "@/components/library/format";
import { Role, useRole } from "@/hooks/useRole";
import "@/components/library/library.css";

export const Route = createFileRoute("/_tabs/library")({
  component: LibraryScreen,
});

type DocumentId = Id<"documents">;

function LibraryScreen() {
  const role = useRole();
  if (role === undefined) return null;
  if (role !== Role.Admin) {
    return (
      <EmptyState
        icon={BookOpen}
        title="No access"
        subtitle="Only an admin can use the Library."
      />
    );
  }
  return <Library />;
}

function Library() {
  const [tagFilter, setTagFilter] = useState<Id<"tags"> | null>(null);
  const documents = useQuery(
    api.documents.list,
    tagFilter ? { tagId: tagFilter } : {}
  );
  const tags = useQuery(api.tags.list);
  const tagNames = tags?.map((tag) => tag.name) ?? [];
  const remove = useMutation(api.documents.remove);
  const retry = useMutation(api.documents.retry);

  const [duplicateId, setDuplicateId] = useState<DocumentId | null>(null);
  const [writing, setWriting] = useState<{ id: DocumentId | null } | null>(null);
  const [highlightId, setHighlightId] = useState<DocumentId | null>(null);
  const rowRefs = useRef(new Map<DocumentId, HTMLDivElement>());

  useEffect(() => {
    if (!highlightId) return;
    rowRefs.current
      .get(highlightId)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = setTimeout(() => setHighlightId(null), 2500);
    return () => clearTimeout(timer);
  }, [highlightId]);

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

  return (
    <div className="screen">
      <ScreenHeader title="Library" />
      <div className="scroll-area">
        <div className="library-column">
          <Composer
            duplicateId={duplicateId}
            onDuplicate={setDuplicateId}
            onShowDuplicate={setHighlightId}
          />
          <PdfUpload onShowDuplicate={setHighlightId} />
          {writing ? (
            <WrittenEditor documentId={writing.id} onClose={() => setWriting(null)} />
          ) : (
            <Button variant="outline" icon={NotebookPen} onClick={() => setWriting({ id: null })}>
              Write a note
            </Button>
          )}

          {documents && (documents.length > 0 || tagFilter) && (
            <>
              <div className="library-list-header">
                <span>Documents</span>
                <select
                  className="library-tag-select"
                  aria-label="Filter by Tag"
                  value={tagFilter ?? ""}
                  onChange={(event) =>
                    setTagFilter((event.target.value || null) as Id<"tags"> | null)
                  }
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
                {documents.map((document) => (
                  <DocumentRow
                    key={document._id}
                    ref={(element) => {
                      if (element) rowRefs.current.set(document._id, element);
                      else rowRefs.current.delete(document._id);
                    }}
                    document={document}
                    highlighted={highlightId === document._id}
                    allTags={tagNames}
                    onSelectTag={setTagFilter}
                    onRetry={() => handleRetry(document._id)}
                    onEditNote={() => setWriting({ id: document._id })}
                    onDelete={() =>
                      handleDelete(document._id, document.title ?? document.url)
                    }
                  />
                ))}
              </div>
            </>
          )}

          {documents?.length === 0 && !tagFilter && <EmptyLibrary />}

          {tags && <TagMergePanel tags={tags} />}
          <UsagePanel />
        </div>
      </div>
    </div>
  );
}

function EmptyLibrary() {
  return (
    <div className="library-empty">
      <BookOpen size={44} strokeWidth={1.5} style={{ margin: "0 auto" }} />
      <p>Your Library is empty</p>
      <p>Paste a link to an article. The app keeps its text for search.</p>
    </div>
  );
}
