import { Panel, SectionHeading } from "@/components/ui";
import { ScoreTable } from "./ScoreTable";
import { bookTitle, type CurrentStudySession } from "./studyView";

export function CurrentSession({ session }: Readonly<{ session: CurrentStudySession }>) {
  const { figure } = session;
  const rows = session.sections.map((section) => ({
    ...section,
    mark: section.sectionId === session.currentSectionId ? "Now" : undefined,
  }));
  return (
    <Panel className="study-current">
      <div className="study-current-text">
        <SectionHeading>Session in progress</SectionHeading>
        <p className="study-title">{bookTitle(session.documentTitle)}</p>
        {session.goal && <p className="study-meta">Goal: {session.goal}</p>}
        <ScoreTable caption="Scores from 0 to 4" rows={rows} />
      </div>
      {figure && (
        <figure className="study-figure">
          <img src={figure.url} width={figure.width} height={figure.height} alt={figure.caption || "Current Figure"} />
          <figcaption>{figure.caption}</figcaption>
        </figure>
      )}
    </Panel>
  );
}
