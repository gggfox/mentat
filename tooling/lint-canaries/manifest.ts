export type Canary = { readonly as: readonly string[]; readonly rules: readonly string[] };

export const CANARIES: Readonly<Record<string, Canary>> = {
  "as-cast.ts": { as: ["convex/lib/canary.ts", "src/lib/canary.ts", "tests/canary.test.ts"], rules: ["plugin:noCast.grit"] },
  "as-const-lookalike.ts": { as: ["src/lib/canary.ts"], rules: ["plugin:noCast.grit"] },
  "angle-cast.ts": { as: ["src/lib/canary.ts"], rules: ["plugin:noCast.grit"] },
  "date-now.ts": { as: ["convex/canary.ts", "src/lib/canary.ts"], rules: ["plugin:noDate.grit"] },
  "new-date.ts": { as: ["convex/library/canary.ts", "src/hooks/canary.ts"], rules: ["plugin:noDate.grit"] },
  "non-null.ts": { as: ["convex/canary.ts", "src/lib/canary.ts"], rules: ["lint/style/noNonNullAssertion"] },
  "floating-promise.ts": { as: ["convex/canary.ts", "src/lib/canary.ts"], rules: ["lint/nursery/noFloatingPromises"] },
  "misused-promise.ts": { as: ["convex/canary.ts", "src/lib/canary.ts"], rules: ["lint/nursery/noMisusedPromises"] },
  "max-params.ts": { as: ["convex/canary.ts", "src/lib/canary.ts"], rules: ["lint/complexity/useMaxParams"] },
  "max-lines.ts": { as: ["convex/canary.ts", "src/lib/canary.ts"], rules: ["lint/complexity/noExcessiveLinesPerFunction"] },
  "cognitive-complexity.ts": {
    as: ["convex/canary.ts", "src/lib/canary.ts"],
    rules: ["lint/complexity/noExcessiveCognitiveComplexity"],
  },
};

export const GUARDED_RULES: readonly string[] = [
  "lint/complexity/noExcessiveCognitiveComplexity",
  "lint/complexity/noExcessiveLinesPerFunction",
  "lint/complexity/useMaxParams",
  "lint/nursery/noFloatingPromises",
  "lint/nursery/noMisusedPromises",
  "lint/style/noNonNullAssertion",
  "plugin:noCast.grit",
  "plugin:noDate.grit",
];
