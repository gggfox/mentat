import { spawn } from "node:child_process";
import { CommandError } from "./errors.ts";

export type RunOptions = { timeoutMs: number; signal?: AbortSignal; maxStdoutBytes?: number };
export type Runner = (command: string, args: readonly string[], options: RunOptions) => Promise<string>;

const STDERR_TAIL_BYTES = 4096;
const DEFAULT_STDOUT_BYTES = 5 * 1024 * 1024;

export const spawnRunner: Runner = (command, args, options) =>
  new Promise((resolve, reject) => {
    const timeout = AbortSignal.timeout(options.timeoutMs);
    const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
    const limit = options.maxStdoutBytes ?? DEFAULT_STDOUT_BYTES;
    const child = spawn(command, [...args], { stdio: ["ignore", "pipe", "pipe"], signal });
    const out: Buffer[] = [];
    let outBytes = 0;
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      outBytes += chunk.length;
      if (outBytes > limit) child.kill("SIGKILL");
      else out.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString("utf8")).slice(-STDERR_TAIL_BYTES);
    });
    child.on("error", (error) => {
      reject(new CommandError(`${command} did not run: ${error.message}`, stderr, signal.aborted));
    });
    child.on("close", (code) => {
      if (signal.aborted) reject(new CommandError(`${command} timed out or was stopped.`, stderr, true));
      else if (outBytes > limit) reject(new CommandError(`${command} wrote too much output.`, stderr, false));
      else if (code !== 0) reject(new CommandError(`${command} exited with code ${code}.`, stderr, false));
      else resolve(Buffer.concat(out).toString("utf8"));
    });
  });
