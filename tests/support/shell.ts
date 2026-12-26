import { execFile } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Writable } from "node:stream";

export const SAFE_PATH = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin";

const temps: string[] = [];

export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "mentat-test-"));
  temps.push(dir);
  return dir;
}

export function removeTempDirs() {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function fakeTool(bin: string, name: string, body: string) {
  writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`);
  chmodSync(join(bin, name), 0o755);
}

export type ShellRun = { args?: string[]; env?: Record<string, string>; cwd?: string; input?: string };
export type ShellResult = { code: number; out: string };

export function feedStdin(stdin: Writable, input: string, fail: (error: Error) => void) {
  stdin.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "EPIPE") fail(error);
  });
  stdin.end(input);
}

export function runBash(script: string, { args = [], env = {}, cwd, input = "" }: ShellRun): Promise<ShellResult> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      "bash",
      [script, ...args],
      { cwd, env: { PATH: SAFE_PATH, ...env } },
      (error, stdout, stderr) => resolve({ code: error ? Number(error.code ?? 1) : 0, out: stdout + stderr }),
    );
    if (child.stdin) feedStdin(child.stdin, input, reject);
  });
}
