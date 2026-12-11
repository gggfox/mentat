import { loadAnswers, loadPrompts, saveRecords, readJson } from "./data.ts";
import { buildMessages, costUsd, estimateTokens, MODELS, recordKey, type GradeRecord, type Mode } from "./judge.ts";

const NOISE: Record<string, { item: number; overallLenient: number; latencyMs: number }> = {
  "openai/gpt-4o-mini": { item: 0.2, overallLenient: 0.25, latencyMs: 900 },
  "typesafe/jev-router": { item: 0.07, overallLenient: 0.05, latencyMs: 2600 },
  "anthropic/claude-haiku-5.5": { item: 0.1, overallLenient: 0.1, latencyMs: 1100 },
};

function rng(seed: number): () => number {
  let s = Math.imul(seed + 7919, 2654435761) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s >>> 8) / 16777216;
  };
}

export function simulate(): void {
  const prompts = loadPrompts();
  const answers = loadAnswers();
  const draft = readJson("labels.draft.json");
  const records = new Map<string, GradeRecord>();
  let seed = 49;
  for (const model of MODELS) {
    const noise = NOISE[model.id];
    if (!noise) continue;
    for (const mode of ["single", "items"] as Mode[]) {
      for (const answer of answers) {
        const prompt = prompts.find((p) => p.id === answer.promptId);
        if (!prompt) continue;
        const rand = rng((seed += 1));
        const truth = draft[answer.id];
        const messages = buildMessages(mode, prompt, answer);
        const inputTokens = estimateTokens(messages.map((m) => m.content).join("\n"));
        let verdict;
        if (mode === "items") {
          const items = truth.items.map((v: boolean) => (rand() < noise.item ? !v : v));
          verdict = { overall: items.every(Boolean), items, feedback: "SIMULATED feedback" };
        } else {
          const base = truth.overall === "pass";
          verdict = {
            overall: rand() < noise.overallLenient ? !base : base,
            items: null,
            feedback: "SIMULATED feedback",
          };
        }
        const outputTokens = mode === "single" ? 55 + Math.floor(rand() * 25) : 90 + Math.floor(rand() * 40);
        const key = recordKey(model.id, mode, answer.id);
        records.set(key, {
          key,
          model: model.id,
          mode,
          answerId: answer.id,
          verdict,
          costUsd: costUsd(model, inputTokens, outputTokens),
          latencyMs: Math.round(noise.latencyMs * (0.7 + rand() * 0.8)),
          inputTokens,
          outputTokens,
          simulated: true,
        });
      }
    }
  }
  saveRecords("fixtures/simulated-responses.json", records);
  console.log(`Wrote ${records.size} SIMULATED records to fixtures/simulated-responses.json`);
}

if (process.argv[1]?.endsWith("simulate.ts")) simulate();
