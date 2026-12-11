import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Answer, GradeRecord, Label, Prompt } from "./judge.ts";

export const DIR = dirname(fileURLToPath(import.meta.url));
export const P = (name: string): string => join(DIR, name);

export function readJson(name: string): any {
  return JSON.parse(readFileSync(P(name), "utf8"));
}

export function loadPrompts(): Prompt[] {
  return readJson("prompts.json");
}
export function loadAnswers(): Answer[] {
  return readJson("answers.json");
}

export function loadLabels(): { labels: Record<string, Label>; source: "owner" | "draft" } {
  const owner: Record<string, Label> = existsSync(P("labels.json")) ? readJson("labels.json") : {};
  if (Object.keys(owner).length > 0) return { labels: owner, source: "owner" };
  return { labels: readJson("labels.draft.json"), source: "draft" };
}

export function loadRecords(file: string): Map<string, GradeRecord> {
  const map = new Map<string, GradeRecord>();
  if (!existsSync(P(file))) return map;
  for (const rec of readJson(file)) map.set(rec.key, rec);
  return map;
}

export function saveRecords(file: string, records: Map<string, GradeRecord>): void {
  writeFileSync(P(file), `${JSON.stringify([...records.values()], null, 1)}\n`);
}
