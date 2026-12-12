import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Config } from "./config.ts";
import type { ClaimedJob, ConvexApi } from "./convexClient.ts";
import { downloadAudio, probeMedia } from "./download.ts";
import { errorMessage, JobError } from "./errors.ts";
import type { Runner } from "./exec.ts";
import { splitAudio } from "./split.ts";
import type { Transcribe } from "./stt.ts";
import { type EmitEvent, type JobEvent, platformOf } from "./wideEvent.ts";

export type JobDeps = {
  config: Config;
  convex: ConvexApi;
  run: Runner;
  transcribe: Transcribe;
  emit: EmitEvent;
  clock: () => number;
};

type Outcome = { title: string; text: string; audioSeconds: number; parts: number; sttMs: number };

const LEASE_MARGIN_SECONDS = 60;
const MAX_ERROR_CHARS = 500;
const MAX_TITLE_CHARS = 500;

async function work(deps: JobDeps, job: ClaimedJob, dir: string, signal: AbortSignal): Promise<Outcome> {
  const { config, run, transcribe, clock } = deps;
  const probe = await probeMedia(run, config, job.url, signal);
  if (probe.durationSeconds > job.maxAudioSeconds) {
    const minutes = Math.floor(job.maxAudioSeconds / 60);
    throw new JobError("too_long", `The audio is longer than the limit of ${minutes} minutes.`);
  }
  const source = await downloadAudio(run, config, { url: job.url, dir }, signal);
  const parts = await splitAudio(run, config, { source, dir }, signal);
  const sttStart = clock();
  const texts: string[] = [];
  for (const part of parts) texts.push(await transcribe(part, signal));
  const text = texts.filter(Boolean).join("\n\n");
  if (!text) throw new JobError("no_speech", "The audio has no speech that the transcriber could read.");
  return {
    title: probe.title.slice(0, MAX_TITLE_CHARS),
    text,
    audioSeconds: probe.durationSeconds,
    parts: parts.length,
    sttMs: Math.round(clock() - sttStart),
  };
}

function toJobError(error: unknown, signal: AbortSignal): JobError {
  if (error instanceof JobError) return error;
  if (signal.aborted) return new JobError("timeout", "The job ran past its lease.");
  return new JobError("internal", errorMessage(error));
}

export async function processJob(deps: JobDeps, job: ClaimedJob): Promise<void> {
  const started = deps.clock();
  const event: JobEvent = {
    event: "media_job",
    job_id: job.jobId,
    attempt: job.attempt,
    platform: platformOf(job.url),
    audio_seconds: 0,
    parts: 0,
    stt_ms: 0,
    total_ms: 0,
    outcome: "failed",
    error_type: "",
    convex_status: "",
  };
  const signal = AbortSignal.timeout(Math.max(1, job.leaseSeconds - LEASE_MARGIN_SECONDS) * 1000);
  const dir = await mkdtemp(join(tmpdir(), "media-"));
  try {
    const outcome = await work(deps, job, dir, signal);
    Object.assign(event, { audio_seconds: outcome.audioSeconds, parts: outcome.parts, stt_ms: outcome.sttMs });
    const totalMs = Math.round(deps.clock() - started);
    event.convex_status = await deps.convex.complete({
      jobId: job.jobId,
      attempt: job.attempt,
      title: outcome.title,
      text: outcome.text,
      audioSeconds: outcome.audioSeconds,
      parts: outcome.parts,
      model: deps.config.sttModel,
      sttMs: outcome.sttMs,
      totalMs,
    });
    event.outcome = event.convex_status === "completed" ? "completed" : "stale";
  } catch (error) {
    await reportFailure(deps, job, toJobError(error, signal), event);
  } finally {
    await rm(dir, { recursive: true, force: true });
    event.total_ms = Math.round(deps.clock() - started);
    deps.emit(event);
  }
}

async function reportFailure(deps: JobDeps, job: ClaimedJob, error: JobError, event: JobEvent): Promise<void> {
  event.error_type = error.kind;
  try {
    event.convex_status = await deps.convex.fail({
      jobId: job.jobId,
      attempt: job.attempt,
      error: error.message.slice(0, MAX_ERROR_CHARS),
    });
  } catch {
    event.outcome = "report_failed";
  }
}
