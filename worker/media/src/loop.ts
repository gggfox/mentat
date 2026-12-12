import { setTimeout as delay } from "node:timers/promises";
import type { ClaimedJob } from "./convexClient.ts";

export type LoopDeps = {
  claim: (signal: AbortSignal) => Promise<ClaimedJob | null>;
  process: (job: ClaimedJob) => Promise<void>;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  beat: () => void;
  onError: (error: unknown) => void;
  pollMinMs: number;
  pollMaxMs: number;
};

export function nextDelay(current: number, minMs: number, maxMs: number): number {
  return Math.min(maxMs, Math.max(minMs, current * 2));
}

const abortableSleep = (ms: number, signal: AbortSignal) => delay(ms, undefined, { signal }).catch(() => undefined);

export async function runLoop(deps: LoopDeps, signal: AbortSignal): Promise<void> {
  const sleep = deps.sleep ?? abortableSleep;
  let wait = 0;
  while (!signal.aborted) {
    deps.beat();
    let job: ClaimedJob | null = null;
    try {
      job = await deps.claim(signal);
    } catch (error) {
      if (signal.aborted) return;
      deps.onError(error);
    }
    if (job) {
      wait = 0;
      await deps.process(job);
      continue;
    }
    wait = nextDelay(wait, deps.pollMinMs, deps.pollMaxMs);
    await sleep(wait, signal);
  }
}
