import type { Infer } from "convex/values";
import { AttemptKind, STUDY_LIMITS, type scoreSumValidator, type studySectionValidator } from "./rules";

type ScoreSum = Infer<typeof scoreSumValidator>;
export type StudySection = Infer<typeof studySectionValidator>;

export type SectionScores = {
  sectionId: StudySection["sectionId"];
  location: string;
  pretest: number | null;
  explainBack: number | null;
  posttest: number | null;
};

export type SectionProgress = SectionScores & { lastScore: number | null; weak: boolean };

function addScore(sum: ScoreSum | undefined, score: number): ScoreSum {
  return { total: (sum?.total ?? 0) + score, count: (sum?.count ?? 0) + 1 };
}

function mean(sum: ScoreSum | undefined): number | null {
  return sum ? Math.round((sum.total / sum.count) * 10) / 10 : null;
}

export function withScore(section: StudySection, kind: AttemptKind, score: number): StudySection {
  switch (kind) {
    case AttemptKind.Pretest:
      return { ...section, pretest: addScore(section.pretest, score) };
    case AttemptKind.Posttest:
      return { ...section, posttest: addScore(section.posttest, score) };
    case AttemptKind.ExplainBack:
      return { ...section, explainBack: score };
    case AttemptKind.Why:
    case AttemptKind.Quiz:
      return section;
  }
}

export function sectionScores({ sectionId, location, ...scores }: StudySection): SectionScores {
  return {
    sectionId,
    location,
    pretest: mean(scores.pretest),
    explainBack: scores.explainBack ?? null,
    posttest: mean(scores.posttest),
  };
}

function lastScore({ pretest, explainBack, posttest }: SectionScores): number | null {
  return posttest ?? explainBack ?? pretest;
}

function merge(newer: SectionProgress | undefined, older: SectionScores): SectionProgress {
  const last = newer?.lastScore ?? lastScore(older);
  return {
    sectionId: older.sectionId,
    location: newer?.location ?? older.location,
    pretest: newer?.pretest ?? older.pretest,
    explainBack: newer?.explainBack ?? older.explainBack,
    posttest: newer?.posttest ?? older.posttest,
    lastScore: last,
    weak: last !== null && last <= STUDY_LIMITS.weakScore,
  };
}

function weakFirst(a: SectionProgress, b: SectionProgress): number {
  return (a.lastScore ?? STUDY_LIMITS.weakScore + 0.05) - (b.lastScore ?? STUDY_LIMITS.weakScore + 0.05);
}

export function sectionProgress(newestFirst: readonly { sections: readonly StudySection[] }[]): SectionProgress[] {
  const found = new Map<string, SectionProgress>();
  for (const session of newestFirst) {
    for (const section of session.sections) {
      found.set(section.sectionId, merge(found.get(section.sectionId), sectionScores(section)));
    }
  }
  return [...found.values()].sort(weakFirst);
}
