import { useId } from "react";
import { formatScore } from "./studyView";

export type ScoreRow = {
  sectionId: string;
  location: string;
  pretest: number | null;
  explainBack: number | null;
  posttest: number | null;
  mark?: string | undefined;
};

export function ScoreTable({ caption, rows }: Readonly<{ caption: string; rows: readonly ScoreRow[] }>) {
  const captionId = useId();
  return (
    <section className="study-scores" aria-labelledby={captionId}>
      <table>
        <caption id={captionId}>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Section</th>
            <th scope="col">Before</th>
            <th scope="col">Explained</th>
            <th scope="col">After</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.sectionId}>
              <th scope="row">
                {row.location} {row.mark && <span className="study-mark">{row.mark}</span>}
              </th>
              <td data-label="Before">{formatScore(row.pretest)}</td>
              <td data-label="Explained">{formatScore(row.explainBack)}</td>
              <td data-label="After">{formatScore(row.posttest)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
