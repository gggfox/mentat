import { useQuery } from "convex/react";
import { SectionHeading, SkeletonGroup, SkeletonLines } from "@/components/ui";
import { formatDate } from "@/components/library/format";
import { api } from "../../../convex/_generated/api";
import { LearningRecords } from "./LearningRecords";
import { ScoreTable } from "./ScoreTable";
import { bookTitle, SESSION_LABEL, type StudyBook } from "./studyView";

export function BookDetail({ book }: Readonly<{ book: StudyBook }>) {
  const detail = useQuery(api.study.history.book, { documentId: book.documentId });
  const { lastSession, nextStep } = book;
  return (
    <div className="study-detail">
      <h2 className="study-title">{bookTitle(book.title)}</h2>
      {nextStep && (
        <section>
          <SectionHeading level={3}>Next step</SectionHeading>
          <p>{nextStep}</p>
        </section>
      )}
      <section>
        <SectionHeading level={3}>Last session</SectionHeading>
        <p className="study-meta">
          {formatDate(lastSession.startedAt)} · {SESSION_LABEL[lastSession.state]}
        </p>
        {lastSession.summary && <p>{lastSession.summary}</p>}
      </section>
      {detail === undefined ? (
        <SkeletonGroup label="Loading the scores">
          <SkeletonLines count={4} />
        </SkeletonGroup>
      ) : (
        <>
          <ScoreTable
            caption="Last scores of each Section, from 0 to 4. Weak Sections are first."
            rows={detail.sections.map((section) => ({ ...section, mark: section.weak ? "Weak" : undefined }))}
          />
          <LearningRecords records={detail.records} />
        </>
      )}
    </div>
  );
}
