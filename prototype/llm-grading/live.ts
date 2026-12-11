import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { loadAnswers, loadPrompts, loadRecords, P, saveRecords } from "./data.ts";
import {
  buildMessages,
  costUsd,
  estimateTokens,
  MAX_OUTPUT_TOKENS,
  MODELS,
  parseVerdict,
  recordKey,
  type Mode,
} from "./judge.ts";

const CAP_USD = 2;
const SPEND_FILE = ".spend.json";
const LIVE_FILE = "fixtures/live-responses.json";
const URL = "https://openrouter.ai/api/v1/chat/completions";

function readSpend(): { totalUsd: number; calls: number } {
  if (!existsSync(P(SPEND_FILE))) return { totalUsd: 0, calls: 0 };
  return JSON.parse(readFileSync(P(SPEND_FILE), "utf8"));
}

function arg(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit?.slice(name.length + 3);
}

export async function live(): Promise<void> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    console.error("OPENROUTER_API_KEY is not set. Export it in this shell, then run again. No call was made.");
    process.exit(1);
  }
  const limit = Number(arg("limit") ?? "1000");
  const only = arg("model");
  const prompts = loadPrompts();
  const answers = loadAnswers();
  const records = loadRecords(LIVE_FILE);
  const spend = readSpend();
  console.log(`Spend so far: $${spend.totalUsd.toFixed(4)} of $${CAP_USD} cap in ${spend.calls} calls.`);
  let made = 0;
  for (const model of MODELS) {
    if (only && !model.id.includes(only)) continue;
    for (const mode of ["single", "items"] as Mode[]) {
      for (const answer of answers) {
        const key = recordKey(model.id, mode, answer.id);
        const prompt = prompts.find((p) => p.id === answer.promptId);
        if (records.has(key) || !prompt || made >= limit) continue;
        const messages = buildMessages(mode, prompt, answer);
        const inTokens = estimateTokens(messages.map((m) => m.content).join("\n"));
        const worst = costUsd(model, inTokens * 1.5, MAX_OUTPUT_TOKENS[mode]);
        if (spend.totalUsd + worst > CAP_USD) {
          console.error(
            `STOP: next call could cost $${worst.toFixed(4)} and would pass the $${CAP_USD} cap. Spent $${spend.totalUsd.toFixed(4)}.`,
          );
          saveRecords(LIVE_FILE, records);
          return;
        }
        const started = performance.now();
        const body: Record<string, unknown> = {
          model: model.id,
          messages,
          max_tokens: MAX_OUTPUT_TOKENS[mode],
          response_format: { type: "json_object" },
        };
        if (model.sendTemperature) body.temperature = 0;
        const res = await fetch(URL, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(60_000),
        });
        const latencyMs = Math.round(performance.now() - started);
        if (!res.ok) {
          console.error(`${model.id} ${mode} ${answer.id}: HTTP ${res.status}. Stopping.`);
          saveRecords(LIVE_FILE, records);
          process.exit(1);
        }
        const json = await res.json();
        const text: string = json.choices?.[0]?.message?.content ?? "";
        const inputTokens: number = json.usage?.prompt_tokens ?? inTokens;
        const outputTokens: number = json.usage?.completion_tokens ?? MAX_OUTPUT_TOKENS[mode];
        const reported: number | undefined = json.usage?.cost ?? undefined;
        const cost = reported ?? Math.max(costUsd(model, inputTokens, outputTokens), model.priceIsAssumed ? worst : 0);
        spend.totalUsd += cost;
        spend.calls += 1;
        writeFileSync(P(SPEND_FILE), JSON.stringify(spend));
        const verdict = parseVerdict(mode, text, prompt.rubric.length);
        records.set(key, {
          key,
          model: model.id,
          mode,
          answerId: answer.id,
          verdict,
          costUsd: cost,
          latencyMs,
          inputTokens,
          outputTokens,
          simulated: false,
        });
        saveRecords(LIVE_FILE, records);
        made += 1;
        console.log(
          `${model.label} ${mode} ${answer.id}: ${verdict ? (verdict.overall ? "pass" : "fail") : "UNPARSED"} $${cost.toFixed(5)} ${latencyMs}ms (total $${spend.totalUsd.toFixed(4)})`,
        );
      }
    }
  }
  console.log(`Done. ${made} new calls. Total spend $${spend.totalUsd.toFixed(4)} of $${CAP_USD}.`);
}
