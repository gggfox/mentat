import { loadConfig } from "./config.ts";
import { makeConvexApi } from "./convexClient.ts";
import { errorMessage } from "./errors.ts";
import { spawnRunner } from "./exec.ts";
import { makeHeartbeat, startHealthServer } from "./health.ts";
import { type JobDeps, processJob } from "./job.ts";
import { runLoop } from "./loop.ts";
import { makeTranscriber } from "./stt.ts";
import { emitToConsole } from "./wideEvent.ts";

const LEASE_MS = 20 * 60 * 1000;
const HEALTH_GRACE_MS = 2 * 60 * 1000;

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const clock = () => performance.now();
  const convex = makeConvexApi(config);
  const heartbeat = makeHeartbeat(LEASE_MS + config.pollMaxMs + HEALTH_GRACE_MS, clock);
  const deps: JobDeps = {
    config,
    convex,
    run: spawnRunner,
    transcribe: makeTranscriber(config),
    emit: emitToConsole,
    clock,
  };
  const server = startHealthServer(config.port, heartbeat);
  const stop = new AbortController();
  for (const name of ["SIGTERM", "SIGINT"] as const) process.once(name, () => stop.abort());
  await runLoop(
    {
      claim: (signal) => convex.claim(signal),
      process: (job) => processJob(deps, job),
      beat: heartbeat.beat,
      onError: (error) => console.error(JSON.stringify({ event: "media_claim_error", error: errorMessage(error) })),
      pollMinMs: config.pollMinMs,
      pollMaxMs: config.pollMaxMs,
    },
    stop.signal,
  );
  server.close();
}

main().catch((error: unknown) => {
  console.error(errorMessage(error));
  process.exit(1);
});
