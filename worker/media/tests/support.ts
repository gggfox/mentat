import { writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { dirname, join } from "node:path";
import { type Config, loadConfig } from "../src/config.ts";
import { CommandError } from "../src/errors.ts";
import type { Runner } from "../src/exec.ts";
import type { JobDeps } from "../src/job.ts";
import { makeConvexApi } from "../src/convexClient.ts";
import { makeTranscriber } from "../src/stt.ts";
import type { JobEvent } from "../src/wideEvent.ts";

export type Recorded = { path: string; auth: string; body: Record<string, unknown> };

export type FakeConvex = { url: string; calls: Recorded[]; reply: Record<string, unknown>; close: () => Promise<void> };

export async function startFakeConvex(): Promise<FakeConvex> {
  const calls: Recorded[] = [];
  const fake: FakeConvex = { url: "", calls, reply: { status: "completed" }, close: async () => {} };
  const server: Server = createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk: Buffer) => {
      raw += chunk.toString("utf8");
    });
    request.on("end", () => {
      calls.push({ path: request.url ?? "", auth: request.headers.authorization ?? "", body: JSON.parse(raw || "{}") });
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(fake.reply));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  fake.url = `http://127.0.0.1:${port}`;
  fake.close = () => new Promise<void>((resolve) => server.close(() => resolve()));
  return fake;
}

export function testConfig(siteUrl: string): Config {
  return loadConfig({ MEDIA_WORKER_TOKEN: "test-token", MENTAT_SITE_URL: siteUrl, STT_API_KEY: "test-stt-key" });
}

export type StubMedia = { durationSeconds?: number; title?: string; downloadStderr?: string; partBytes?: number };

export function stubRunner(media: StubMedia, log: string[] = []): Runner {
  return async (command, args) => {
    log.push(`${command} ${args.includes("--dump-json") ? "probe" : "run"}`);
    if (command === "yt-dlp" && args.includes("--dump-json")) {
      return JSON.stringify({ title: media.title ?? "A talk", duration: media.durationSeconds ?? 600 });
    }
    if (command === "yt-dlp") {
      if (media.downloadStderr) throw new CommandError("yt-dlp exited with code 1.", media.downloadStderr, false);
      const template = String(args[args.indexOf("-o") + 1]);
      await writeFile(template.replace("%(ext)s", "webm"), "audio");
      return "";
    }
    const pattern = String(args.at(-1));
    await writeFile(join(dirname(pattern), "part-000.mp3"), Buffer.alloc(media.partBytes ?? 100));
    return "";
  };
}

export function stubFetch(texts: string[], calls: { headers: unknown; model: unknown }[] = []): typeof fetch {
  let index = 0;
  return async (_url, init) => {
    const form = init?.body;
    calls.push({ headers: init?.headers, model: form instanceof FormData ? form.get("model") : null });
    return Response.json({ text: texts[index++] ?? "" });
  };
}

export function makeDeps(config: Config, runner: Runner, texts: string[], events: JobEvent[]): JobDeps {
  let tick = 0;
  return {
    config,
    convex: makeConvexApi(config),
    run: runner,
    transcribe: makeTranscriber(config, stubFetch(texts)),
    emit: (event) => events.push(event),
    clock: () => (tick += 10),
  };
}
