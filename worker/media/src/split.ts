import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import type { Config } from "./config.ts";
import { CommandError, JobError } from "./errors.ts";
import type { Runner } from "./exec.ts";

const SIZE_MARGIN = 0.9;

export function segmentSeconds(config: Config): number {
  const bytesPerSecond = (config.audioBitrateKbps * 1000) / 8;
  return Math.floor((config.maxPartBytes * SIZE_MARGIN) / bytesPerSecond);
}

export async function splitAudio(
  run: Runner,
  config: Config,
  request: { source: string; dir: string },
  signal: AbortSignal,
): Promise<string[]> {
  const args = [
    "-nostdin",
    "-loglevel",
    "error",
    "-i",
    request.source,
    "-vn",
    "-ac",
    "1",
    "-c:a",
    "libmp3lame",
    "-b:a",
    `${config.audioBitrateKbps}k`,
    "-f",
    "segment",
    "-segment_time",
    String(segmentSeconds(config)),
    "-reset_timestamps",
    "1",
    join(request.dir, "part-%03d.mp3"),
  ];
  try {
    await run("ffmpeg", args, { timeoutMs: config.convertTimeoutMs, signal });
  } catch (error) {
    if (error instanceof CommandError && error.timedOut) throw new JobError("timeout", "The conversion took too long.");
    throw new JobError("convert", "ffmpeg could not convert the audio.");
  }
  const names = (await readdir(request.dir)).filter((name) => /^part-\d+\.mp3$/.test(name)).sort();
  if (names.length === 0) throw new JobError("convert", "ffmpeg produced no audio.");
  if (names.length > config.maxParts) throw new JobError("too_big", "The audio needs too many parts.");
  const parts = names.map((name) => join(request.dir, name));
  for (const part of parts) {
    if ((await stat(part)).size > config.maxPartBytes) throw new JobError("too_big", "An audio part is too large.");
  }
  return parts;
}
