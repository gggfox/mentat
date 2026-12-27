import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { BookDetail } from "@/components/study/BookDetail";
import { CurrentSession } from "@/components/study/CurrentSession";
import { bookTitle, type StudyBook } from "@/components/study/studyView";
import { formatDate } from "@/components/library/format";
import { EmptyState, Page, Panel, Skeleton, SkeletonGroup } from "@/components/ui";
import { GraduationCap } from "@/components/ui/icons";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { Role, useRole } from "@/hooks/useRole";
import { api } from "../../../convex/_generated/api";
import "@/components/study/study.css";

export const Route = createFileRoute("/_tabs/study")({
  component: StudyScreen,
});

const WIDE_QUERY = "(min-width: 1100px)";

function StudyScreen() {
  const role = useRole();
  return (
    <Page title="Study" width="wide">
      {role === undefined && <StudySkeleton />}
      {role === Role.Admin && <Study />}
      {role === Role.Member && (
        <EmptyState icon={<GraduationCap size={48} />} title="No access" framed role="alert">
          Only an admin can use Study.
        </EmptyState>
      )}
    </Page>
  );
}

function Study() {
  const books = useQuery(api.study.history.books);
  const current = useQuery(api.study.history.current);
  const wide = useMediaQuery(WIDE_QUERY);
  const [selectedId, setSelectedId] = useState<StudyBook["documentId"] | null>(null);

  if (books === undefined || current === undefined) return <StudySkeleton />;
  if (books.length === 0) return <EmptyStudy />;

  const selected = books.find((book) => book.documentId === selectedId) ?? (wide ? books[0] : undefined);
  return (
    <>
      {current && <CurrentSession session={current} />}
      <div className="study-layout">
        <ul className="study-books" aria-label="Books">
          {books.map((book) => {
            const isSelected = book.documentId === selected?.documentId;
            return (
              <li key={book.documentId}>
                <BookRow
                  book={book}
                  selected={isSelected}
                  onSelect={() => setSelectedId(isSelected && !wide ? null : book.documentId)}
                />
                {isSelected && !wide && <BookDetail book={book} />}
              </li>
            );
          })}
        </ul>
        {wide && selected && (
          <Panel>
            <BookDetail key={selected.documentId} book={selected} />
          </Panel>
        )}
      </div>
    </>
  );
}

type BookRowProps = { book: StudyBook; selected: boolean; onSelect: () => void };

function BookRow({ book, selected, onSelect }: Readonly<BookRowProps>) {
  const weak = book.weakCount === 1 ? "1 weak Section" : `${book.weakCount} weak Sections`;
  return (
    <button type="button" className="study-book" aria-expanded={selected} onClick={onSelect}>
      <span className="study-book-title">{bookTitle(book.title)}</span>
      <span className="study-meta">
        {formatDate(book.lastSession.startedAt)} · {weak}
      </span>
      {book.nextStep && <span className="study-book-next">Next: {book.nextStep}</span>}
    </button>
  );
}

function StudySkeleton() {
  return (
    <SkeletonGroup label="Loading Study" className="study-books">
      {[0, 1, 2].map((row) => (
        <div key={row} className="study-book">
          <Skeleton width="60%" height="1.1em" />
          <Skeleton width="35%" />
        </div>
      ))}
    </SkeletonGroup>
  );
}

function EmptyStudy() {
  return (
    <EmptyState icon={<GraduationCap size={48} />} title="No Study session yet" framed>
      Ask Claude to study a book from your Library with you. The scores show here.
    </EmptyState>
  );
}
