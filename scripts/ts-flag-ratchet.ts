import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const BASELINE_PATH = "tests/tsFlagRatchet.baseline.json";
export const FLAGS = ["noUncheckedIndexedAccess", "exactOptionalPropertyTypes"] as const;
const PROJECTS = [".", "convex"] as const;

export type Counts = Record<(typeof FLAGS)[number], number>;

export function countErrors(flag: string): number {
  let total = 0;
  for (const project of PROJECTS) {
    const run = spawnSync(
      "pnpm",
      ["exec", "tsc", "-p", project, "--noEmit", `--${flag}`, "--singleThreaded", "--pretty", "false"],
      {
        encoding: "utf8",
        maxBuffer: 1 << 26,
      },
    );
    if (run.error || (run.status !== 0 && run.status !== 2)) {
      throw new Error(`tsc did not run for ${project}: ${run.error?.message ?? `exit ${run.status}`}`);
    }
    total += (run.stdout.match(/error TS\d+/g) ?? []).length;
  }
  return total;
}

export function scan(): Counts {
  return { noUncheckedIndexedAccess: countErrors(FLAGS[0]), exactOptionalPropertyTypes: countErrors(FLAGS[1]) };
}

export function readBaseline(): Counts {
  const baseline: Counts = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
  return baseline;
}

export function growth(current: Counts, baseline: Counts): { flag: string; count: number; allowed: number }[] {
  return FLAGS.filter((flag) => current[flag] > baseline[flag]).map((flag) => ({
    flag,
    count: current[flag],
    allowed: baseline[flag],
  }));
}

export function lowered(current: Counts, baseline: Counts): Counts {
  return {
    noUncheckedIndexedAccess: Math.min(current.noUncheckedIndexedAccess, baseline.noUncheckedIndexedAccess),
    exactOptionalPropertyTypes: Math.min(current.exactOptionalPropertyTypes, baseline.exactOptionalPropertyTypes),
  };
}

function main(args: string[]) {
  const current = scan();
  if (args.includes("--init")) writeFileSync(BASELINE_PATH, `${JSON.stringify(current, null, 2)}\n`);
  else if (args.includes("--update"))
    writeFileSync(BASELINE_PATH, `${JSON.stringify(lowered(current, readBaseline()), null, 2)}\n`);
  else {
    const over = growth(current, readBaseline());
    for (const { flag, count, allowed } of over) console.log(`${flag}: ${count} errors, ${allowed} allowed`);
    process.exitCode = over.length > 0 ? 1 : 0;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
