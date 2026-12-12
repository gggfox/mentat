import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.ts";
import { makeConvexApi, parseClaim } from "../src/convexClient.ts";
import { classifyDownloadError, parseProbe } from "../src/download.ts";
import { CommandError } from "../src/errors.ts";
import { spawnRunner } from "../src/exec.ts";
import { makeHeartbeat } from "../src/health.ts";
import { nextDelay, runLoop } from "../src/loop.ts";
import { segmentSeconds } from "../src/split.ts";
import { makeTranscriber } from "../src/stt.ts";
import { platformOf } from "../src/wideEvent.ts";
import { startFakeConvex, stubFetch, testConfig } from "./support.ts";

describe("config", () => {
  it("lists the names of missing variables and never the values", () => {
    expect(() => loadConfig({ STT_API_KEY: "secret-value" })).toThrow("MEDIA_WORKER_TOKEN, MENTAT_SITE_URL");
    expect(() => loadConfig({ STT_API_KEY: "secret-value" })).not.toThrow(/secret-value/);
  });

  it("keeps only the origin of the site URL", () => {
    const config = loadConfig({
      MEDIA_WORKER_TOKEN: "t",
      MENTAT_SITE_URL: "https://a.convex.site/path/",
      STT_API_KEY: "k",
    });
    expect(config.siteUrl).toBe("https://a.convex.site");
  });
});

describe("download", () => {
  it("parses the probe and rejects a missing duration", () => {
    expect(parseProbe('{"title":" T ","duration":12.5}')).toEqual({ title: "T", durationSeconds: 12.5 });
    expect(() => parseProbe('{"title":"T"}')).toThrow("live stream");
    expect(() => parseProbe("not json")).toThrow("media information");
  });

  it("names a PO token error", () => {
    const error = classifyDownloadError(new CommandError("x", "Sign in to confirm you're not a bot", false));
    expect(error.kind).toBe("youtube_blocked");
  });

  it("keeps the last stderr line of other errors", () => {
    const error = classifyDownloadError(new CommandError("x", "a\nERROR: Unsupported URL", false));
    expect(error.message).toBe("The download failed: ERROR: Unsupported URL");
  });
});

describe("split", () => {
  it("keeps each part under the size limit", () => {
    const config = testConfig("http://127.0.0.1:1");
    expect(segmentSeconds(config) * config.audioBitrateKbps * 125 < config.maxPartBytes).toBe(true);
  });
});

describe("stt", () => {
  it("sends the model and the key to the configured URL and trims the text", async () => {
    const config = testConfig("http://127.0.0.1:1");
    const { writeFile } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const file = join(tmpdir(), `stt-test-${process.pid}.mp3`);
    await writeFile(file, "x");
    const calls: { headers: unknown; model: unknown }[] = [];
    const transcribe = makeTranscriber(config, stubFetch(["  hi  "], calls));
    expect(await transcribe(file, new AbortController().signal)).toBe("hi");
    expect(calls[0]?.model).toBe("whisper-1");
    expect(calls[0]?.headers).toEqual({ Authorization: "Bearer test-stt-key" });
  });

  it("keeps the response body out of the error", async () => {
    const config = testConfig("http://127.0.0.1:1");
    const failing: typeof fetch = async () => new Response("bad key sk-secret", { status: 401 });
    const { writeFile } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const file = join(tmpdir(), `stt-test2-${process.pid}.mp3`);
    await writeFile(file, "x");
    const error = await makeTranscriber(config, failing)(file, new AbortController().signal).catch((e: unknown) => e);
    expect(String(error)).toContain("401");
    expect(String(error)).not.toContain("sk-secret");
  });
});

describe("convex client", () => {
  it("parses a claim and an idle answer", async () => {
    expect(parseClaim({ job: null })).toBeNull();
    expect(parseClaim({ job: { jobId: "a", attempt: 1, url: "u", maxAudioSeconds: 1, leaseSeconds: 2 } })?.jobId).toBe(
      "a",
    );
    expect(() => parseClaim({ job: { jobId: "a" } })).toThrow("incomplete");
  });

  it("claims with the Bearer token", async () => {
    const fake = await startFakeConvex();
    fake.reply = { job: null };
    try {
      expect(await makeConvexApi(testConfig(fake.url)).claim()).toBeNull();
      expect(fake.calls[0]).toMatchObject({ path: "/media/claim", auth: "Bearer test-token" });
    } finally {
      await fake.close();
    }
  });
});

describe("loop", () => {
  it("doubles the wait up to the maximum", () => {
    expect([0, 2000, 4000, 40000].map((w) => nextDelay(w, 2000, 60000))).toEqual([2000, 4000, 8000, 60000]);
  });

  it("backs off while idle, resets after a job and survives a claim error", async () => {
    const stop = new AbortController();
    const waits: number[] = [];
    const processed: string[] = [];
    const answers: (() => Promise<{ jobId: string } | null>)[] = [
      async () => null,
      async () => null,
      async () => {
        throw new Error("network");
      },
      async () => ({ jobId: "j" }),
      async () => null,
    ];
    const errors: unknown[] = [];
    await runLoop(
      {
        claim: async () => {
          const next = answers.shift();
          if (!next) {
            stop.abort();
            return null;
          }
          const job = await next();
          return job ? { ...job, attempt: 1, url: "u", maxAudioSeconds: 1, leaseSeconds: 1 } : null;
        },
        process: async (job) => {
          processed.push(job.jobId);
        },
        sleep: async (ms) => {
          waits.push(ms);
        },
        beat: () => {},
        onError: (error) => errors.push(error),
        pollMinMs: 1000,
        pollMaxMs: 4000,
      },
      stop.signal,
    );
    expect(waits).toEqual([1000, 2000, 4000, 1000, 2000]);
    expect(processed).toEqual(["j"]);
    expect(errors).toHaveLength(1);
  });
});

describe("health", () => {
  it("is unhealthy after a long silence", () => {
    let now = 0;
    const heartbeat = makeHeartbeat(100, () => now);
    now = 100;
    expect(heartbeat.isHealthy()).toBe(true);
    now = 101;
    expect(heartbeat.isHealthy()).toBe(false);
    heartbeat.beat();
    expect(heartbeat.isHealthy()).toBe(true);
  });
});

describe("spawnRunner", () => {
  it("returns stdout, rejects a non-zero exit and stops on timeout", async () => {
    expect(await spawnRunner(process.execPath, ["-e", "console.log('ok')"], { timeoutMs: 10_000 })).toBe("ok\n");
    await expect(spawnRunner(process.execPath, ["-e", "process.exit(3)"], { timeoutMs: 10_000 })).rejects.toThrow(
      "code 3",
    );
    const slow = spawnRunner(process.execPath, ["-e", "setTimeout(()=>{},60000)"], { timeoutMs: 200 });
    await expect(slow).rejects.toMatchObject({ timedOut: true });
  });
});

describe("platformOf", () => {
  it("strips common prefixes", () => {
    expect(platformOf("https://www.instagram.com/reel/x")).toBe("instagram.com");
    expect(platformOf("not a url")).toBe("unknown");
  });
});
