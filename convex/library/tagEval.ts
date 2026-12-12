import { tagKey } from "./tag";

export const TAG_EVAL_MAX_CASES = 50;
export const TAG_EVAL_EDIT_SCAN_LIMIT = 500;

export type TagEvalScore = {
  precision: number;
  recall: number;
  firstTagHit: boolean;
};

export type TagEvalSummary = {
  caseCount: number;
  failedCount: number;
  precision: number;
  recall: number;
  firstTagHitRate: number;
};

function keys(names: readonly string[]): string[] {
  return names.map(tagKey);
}

export function scoreTagSelection(selected: readonly string[], expected: readonly string[]): TagEvalScore {
  const selectedKeys = keys(selected);
  const expectedKeys = new Set(keys(expected));
  const first = selectedKeys[0];
  const matches = selectedKeys.filter((key) => expectedKeys.has(key)).length;
  return {
    precision: selectedKeys.length ? matches / selectedKeys.length : 0,
    recall: expectedKeys.size ? matches / expectedKeys.size : 0,
    firstTagHit: first !== undefined && expectedKeys.has(first),
  };
}

export function summarizeTagEval(scores: readonly TagEvalScore[], failedCount: number): TagEvalSummary {
  const caseCount = scores.length + failedCount;
  const mean = (pick: (score: TagEvalScore) => number) =>
    caseCount ? scores.reduce((total, score) => total + pick(score), 0) / caseCount : 0;
  return {
    caseCount,
    failedCount,
    precision: mean((score) => score.precision),
    recall: mean((score) => score.recall),
    firstTagHitRate: mean((score) => (score.firstTagHit ? 1 : 0)),
  };
}
