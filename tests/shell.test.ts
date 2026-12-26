import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { feedStdin, removeTempDirs, runBash, tempDir } from "./support/shell";

const MORE_THAN_THE_PIPE_HOLDS = "x".repeat(8 * 1024 * 1024);

afterEach(removeTempDirs);

function script(body: string) {
  const path = join(tempDir(), "script.sh");
  writeFileSync(path, body);
  return path;
}

describe("runBash", () => {
  it("gives the exit code and output of a script that exits before it reads stdin", async () => {
    const exits = script("echo out\necho err >&2\nexit 3\n");
    expect(await runBash(exits, { input: MORE_THAN_THE_PIPE_HOLDS })).toEqual({ code: 3, out: "out\nerr\n" });
  });

  it("gives the script all of its input", async () => {
    const counts = script("wc -c | tr -d ' '\n");
    expect(await runBash(counts, { input: MORE_THAN_THE_PIPE_HOLDS })).toEqual({
      code: 0,
      out: `${MORE_THAN_THE_PIPE_HOLDS.length}\n`,
    });
  });
});

describe("feedStdin", () => {
  function errorsAfter(code: string) {
    const stdin = new PassThrough();
    const failed: Error[] = [];
    feedStdin(stdin, "", (error) => failed.push(error));
    const error = Object.assign(new Error(code), { code });
    stdin.emit("error", error);
    return { error, failed };
  }

  it("ignores EPIPE", () => {
    expect(errorsAfter("EPIPE").failed).toEqual([]);
  });

  it("fails on each other error", () => {
    const { error, failed } = errorsAfter("ECONNRESET");
    expect(failed).toEqual([error]);
  });
});
