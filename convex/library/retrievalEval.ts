export const RETRIEVAL_EVAL_TOP_K = 5;
export const RETRIEVAL_EVAL_MAX_QUESTIONS = 50;
export const RETRIEVAL_EVAL_MAX_QUESTION_LENGTH = 500;
export const REBUILD_MAX_DOCUMENTS = 50;

export type RetrievalCaseResult = {
  question: string;
  expectedUrl: string;
  rank: number | null;
  failed: boolean;
};

export type RetrievalEvalSummary = {
  questionCount: number;
  failedCount: number;
  hitCount: number;
  hitRate: number;
  meanReciprocalRank: number;
};

export function rankOfDocument(resultDocumentIds: readonly string[], expectedDocumentId: string): number | null {
  const index = resultDocumentIds.indexOf(expectedDocumentId);
  return index === -1 ? null : index + 1;
}

export function summarizeRetrievalEval(cases: readonly RetrievalCaseResult[]): RetrievalEvalSummary {
  const questionCount = cases.length;
  const hits = cases.filter((item) => !item.failed && item.rank !== null);
  const reciprocalTotal = hits.reduce((total, item) => total + 1 / (item.rank ?? Number.POSITIVE_INFINITY), 0);
  return {
    questionCount,
    failedCount: cases.filter((item) => item.failed).length,
    hitCount: hits.length,
    hitRate: questionCount ? hits.length / questionCount : 0,
    meanReciprocalRank: questionCount ? reciprocalTotal / questionCount : 0,
  };
}
