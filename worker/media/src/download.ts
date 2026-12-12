import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Config } from "./config.ts";
import { CommandError, JobError } from "./errors.ts";
import type { Runner } from "./exec.ts";

export type Probe = { title: string; durationSeconds: number };

const BLOCKED = /http error 403|po[ _-]?token|sign in to confirm|not a bot|confirm you.re not/i;
const BASE_ARGS = ["--no-playlist", "--no-warnings", "--no-progress"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function classifyDownloadError(error: unknown): JobError {
  if (!(error instanceof CommandError)) return new JobError("download", "The download failed.");
  if (error.timedOut) return new JobError("timeout", "The download took too long.");
  if (BLOCKED.test(error.stderr)) {
    return new JobError(
      "youtube_blocked",
      "The platform blocked the download (HTTP 403 or a PO token check). The worker cannot get this link.",
    );
  }
  const last = error.stderr.trim().split("\n").at(-1)?.trim() ?? "";
  return new JobError("download", last ? `The download failed: ${last}` : "The download failed.");
}

export function parseProbe(stdout: string): Probe {
  let data: unknown;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new JobError("download", "yt-dlp did not return media information.");
  }
  if (!isRecord(data)) throw new JobError("download", "yt-dlp did not return media information.");
  const duration = data["duration"];
  if (typeof duration !== "number" || !(duration > 0)) {
    throw new JobError("download", "The link has no known audio duration. It may be a live stream.");
  }
  const title = typeof data["title"] === "string" ? data["title"].trim() : "";
  return { title: title || "Untitled media", durationSeconds: duration };
}

export async function probeMedia(run: Runner, config: Config, url: string, signal: AbortSignal): Promise<Probe> {
  try {
    const stdout = await run("yt-dlp", ["--dump-json", ...BASE_ARGS, "--", url], {
      timeoutMs: config.downloadTimeoutMs,
      signal,
    });
    return parseProbe(stdout);
  } catch (error) {
    throw error instanceof JobError ? error : classifyDownloadError(error);
  }
}

export async function downloadAudio(
  run: Runner,
  config: Config,
  request: { url: string; dir: string },
  signal: AbortSignal,
): Promise<string> {
  const args = [
    "-f",
    "bestaudio/best",
    ...BASE_ARGS,
    "--max-filesize",
    String(config.maxDownloadBytes),
    "-o",
    join(request.dir, "source.%(ext)s"),
    "--",
    request.url,
  ];
  try {
    await run("yt-dlp", args, { timeoutMs: config.downloadTimeoutMs, signal });
  } catch (error) {
    throw classifyDownloadError(error);
  }
  const file = (await readdir(request.dir)).find((name) => name.startsWith("source."));
  if (!file) throw new JobError("download", "The download produced no file. It may be over the size limit.");
  return join(request.dir, file);
}
