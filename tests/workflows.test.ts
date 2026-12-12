import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(__dirname, "..", ".github", "workflows");
const files = readdirSync(dir).filter((name) => name.endsWith(".yml"));
const read = (name: string) => readFileSync(join(dir, name), "utf8");

describe.each(files)("workflow %s", (name) => {
  const text = read(name);

  it("pins each action to a full commit SHA", () => {
    const uses = [...text.matchAll(/^\s*-?\s*uses:\s*(\S+)/gm)].map((m) => m[1]);
    expect(uses.length).toBeGreaterThan(0);
    for (const ref of uses.filter((u) => !u?.startsWith("./"))) {
      expect(ref, ref).toMatch(/@[0-9a-f]{40}$/);
    }
  });

  it("sets timeout-minutes on each job", () => {
    const jobs = text.split(/^jobs:\s*$/m)[1] ?? "";
    const ids = [...jobs.matchAll(/^ {2}([\w-]+):\s*$/gm)];
    expect(ids.length).toBeGreaterThan(0);
    const timeouts = [...jobs.matchAll(/^ {4}timeout-minutes:\s*\d+\s*$/gm)];
    const reusable = [...jobs.matchAll(/^ {4}uses:/gm)];
    expect(timeouts).toHaveLength(ids.length - reusable.length);
  });

  it("sets no timeout-minutes on a job that calls a reusable workflow", () => {
    const jobs = text.split(/^jobs:\s*$/m)[1] ?? "";
    const blocks = jobs.split(/^ {2}(?=[\w-]+:\s*$)/m);
    for (const block of blocks.filter((b) => /^ {4}uses:/m.test(b))) {
      expect(block).not.toMatch(/^ {4}timeout-minutes:/m);
    }
  });

  it("limits permissions to read at the top level", () => {
    expect(text).toMatch(/^permissions:\n {2}contents: read\n/m);
  });

  it("sets a concurrency group", () => {
    expect(text).toMatch(/^concurrency:\n {2}group:/m);
  });
});
