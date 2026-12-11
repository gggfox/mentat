import { loadAnswers, loadLabels, loadRecords, P } from "./data.ts";
import { MODELS, recordKey, type GradeRecord, type Label, type Mode } from "./judge.ts";
import { writeFileSync } from "node:fs";

const pct = (n: number, d: number): string => (d === 0 ? "-" : `${((100 * n) / d).toFixed(0)}%`);
const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

function kappa(pairs: [boolean, boolean][]): string {
  const n = pairs.length;
  if (n === 0) return "-";
  const agree = pairs.filter(([a, b]) => a === b).length / n;
  const pa = pairs.filter(([a]) => a).length / n;
  const pb = pairs.filter(([, b]) => b).length / n;
  const chance = pa * pb + (1 - pa) * (1 - pb);
  return chance === 1 ? "-" : ((agree - chance) / (1 - chance)).toFixed(2);
}

export function report(): void {
  const answers = loadAnswers();
  const { labels, source } = loadLabels();
  const liveRecords = loadRecords("fixtures/live-responses.json");
  const simRecords = loadRecords("fixtures/simulated-responses.json");
  const pick = (model: string, mode: Mode, id: string): GradeRecord | undefined =>
    liveRecords.get(recordKey(model, mode, id)) ?? simRecords.get(recordKey(model, mode, id));
  const labeled = answers.filter((a) => labels[a.id]);
  const out: string[] = [];
  out.push("# PROTOTYPE 49: LLM grading report (throwaway)", "");
  out.push(
    `Labels: ${source === "owner" ? "owner labels" : "DRAFT labels written by the agent, not the owner. Agreement is not valid."} (${labeled.length} answers)`,
  );
  const anySim = MODELS.some((m) => answers.some((a) => pick(m.id, "single", a.id)?.simulated));
  if (anySim)
    out.push(
      "Responses: SIMULATED for some or all cells. Numbers show the report works. They are not real model results. Run `pnpm proto:grading:live` for real ones.",
    );
  out.push(
    "",
    "| Model | Mode | n | Overall agree | Kappa | False pass | False fail | Item agree | Cost per grading | p50 latency | Source |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
  );
  const pooled: Record<string, { agree: number; n: number; cost: number }> = {};
  for (const model of MODELS) {
    for (const mode of ["single", "items"] as Mode[]) {
      const rows = labeled
        .map((a) => ({ rec: pick(model.id, mode, a.id), label: labels[a.id] as Label }))
        .filter((r) => r.rec?.verdict);
      const pairs: [boolean, boolean][] = rows.map((r) => [
        r.rec?.verdict?.overall ?? false,
        r.label.overall === "pass",
      ]);
      const agree = pairs.filter(([a, b]) => a === b).length;
      const falsePass = pairs.filter(([j, h]) => j && !h).length;
      const falseFail = pairs.filter(([j, h]) => !j && h).length;
      let itemAgree = "-";
      if (mode === "items") {
        let hit = 0;
        let total = 0;
        for (const r of rows)
          r.rec?.verdict?.items?.forEach((v, i) => {
            total += 1;
            if (v === r.label.items[i]) hit += 1;
          });
        itemAgree = pct(hit, total);
      }
      const costs = rows.map((r) => r.rec?.costUsd ?? 0);
      const lat = rows.map((r) => r.rec?.latencyMs ?? 0);
      const src = rows.every((r) => r.rec?.simulated)
        ? "simulated"
        : rows.some((r) => r.rec?.simulated)
          ? "mixed"
          : "live";
      const avgCost = costs.reduce((s, c) => s + c, 0) / Math.max(1, costs.length);
      out.push(
        `| ${model.label} | ${mode === "single" ? "one pass/fail" : "per rubric item"} | ${rows.length} | ${pct(agree, pairs.length)} | ${kappa(pairs)} | ${pct(falsePass, pairs.length)} | ${pct(falseFail, pairs.length)} | ${itemAgree} | $${avgCost.toFixed(5)} | ${median(lat)} ms | ${src} |`,
      );
      const p = (pooled[mode] ??= { agree: 0, n: 0, cost: 0 });
      p.agree += agree;
      p.n += pairs.length;
      p.cost += costs.reduce((s, c) => s + c, 0);
    }
  }
  out.push(
    "",
    "## By mode, all models together",
    "",
    "| Mode | Overall agree | Cost per 1,000 gradings |",
    "|---|---|---|",
  );
  for (const mode of ["single", "items"] as Mode[]) {
    const p = pooled[mode];
    if (p)
      out.push(
        `| ${mode === "single" ? "one pass/fail" : "per rubric item"} | ${pct(p.agree, p.n)} | $${((p.cost / Math.max(1, p.n)) * 1000).toFixed(2)} |`,
      );
  }
  out.push(
    "",
    "## Agreement between models (overall verdict)",
    "",
    "| Pair | one pass/fail | per rubric item |",
    "|---|---|---|",
  );
  for (let i = 0; i < MODELS.length; i++) {
    for (let j = i + 1; j < MODELS.length; j++) {
      const a = MODELS[i],
        b = MODELS[j];
      if (!a || !b) continue;
      const cells = (["single", "items"] as Mode[]).map((mode) => {
        const both = answers
          .map((x) => [pick(a.id, mode, x.id)?.verdict, pick(b.id, mode, x.id)?.verdict])
          .filter(([u, v]) => u && v);
        return pct(both.filter(([u, v]) => u?.overall === v?.overall).length, both.length);
      });
      out.push(`| ${a.label} vs ${b.label} | ${cells[0]} | ${cells[1]} |`);
    }
  }
  const text = out.join("\n");
  console.log(text);
  writeFileSync(P("report.out.md"), `${text}\n`);
}
