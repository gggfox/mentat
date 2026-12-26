import { execFile } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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

export function runBash(script: string, { args = [], env = {}, cwd, input = "" }: ShellRun): Promise<ShellResult> {
  return new Promise((resolve) => {
    const child = execFile(
      "bash",
      [script, ...args],
      { cwd, env: { PATH: SAFE_PATH, ...env } },
      (error, stdout, stderr) => resolve({ code: error ? Number(error.code ?? 1) : 0, out: stdout + stderr }),
    );
    child.stdin?.end(input);
  });
}
