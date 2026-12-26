export const HYBRID_SEARCH = {
  maxTerms: 16,
  maxTermBytes: 32,
  candidates: 64,
  candidatesWithTags: 256,
  rankConstant: 60,
} as const;

export const MatchedBy = {
  Words: "words",
  Meaning: "meaning",
  Both: "both",
} as const;

export type MatchedBy = (typeof MatchedBy)[keyof typeof MatchedBy];

export type Match<Id extends string> = { id: Id; score: number };
export type MergedMatch<Id extends string> = Match<Id> & { matchedBy: MatchedBy };

const COMMON_WORDS = new Set(
  (
    "a about all an and are as at be by can did do does for from has have how i if in into is it me my of on or tell that the their this to was " +
    "what when where which who why will with you your " +
    "al como con cual cuando de del donde el en es esta este la las lo los me mi para por que se sin son su un una y"
  ).split(" "),
);

export function searchTerms(question: string): string {
  const words = question
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0 && byteLength(word) <= HYBRID_SEARCH.maxTermBytes);
  const unique = [...new Set(words)];
  const rare = unique.filter((word) => !COMMON_WORDS.has(word));
  return (rare.length > 0 ? rare : unique).slice(0, HYBRID_SEARCH.maxTerms).join(" ");
}

function byteLength(word: string): number {
  return new TextEncoder().encode(word).length;
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let sumA = 0;
  let sumB = 0;
  for (const [i, x] of a.entries()) {
    const y = b[i] ?? 0;
    dot += x * y;
    sumA += x * x;
    sumB += y * y;
  }
  return sumA === 0 || sumB === 0 ? 0 : dot / Math.sqrt(sumA * sumB);
}

export function mergeMatches<Id extends string>(
  byMeaning: readonly Match<Id>[],
  byWords: readonly Match<Id>[],
): MergedMatch<Id>[] {
  const merged = new Map<Id, MergedMatch<Id> & { rankScore: number }>();
  for (const [rank, match] of byMeaning.entries()) {
    merged.set(match.id, { ...match, matchedBy: MatchedBy.Meaning, rankScore: rankScore(rank) });
  }
  for (const [rank, match] of byWords.entries()) {
    const found = merged.get(match.id);
    merged.set(match.id, {
      ...match,
      matchedBy: found ? MatchedBy.Both : MatchedBy.Words,
      rankScore: (found?.rankScore ?? 0) + rankScore(rank),
    });
  }
  return [...merged.values()]
    .sort((a, b) => b.rankScore - a.rankScore || b.score - a.score)
    .map(({ id, score, matchedBy }) => ({ id, score, matchedBy }));
}

function rankScore(rank: number): number {
  return 1 / (HYBRID_SEARCH.rankConstant + rank + 1);
}
