import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ClaimedJob } from "../src/convexClient.ts";
import { processJob } from "../src/job.ts";
import type { JobEvent } from "../src/wideEvent.ts";
import { type FakeConvex, makeDeps, startFakeConvex, stubRunner, testConfig } from "./support.ts";

const JOB: ClaimedJob = {
  jobId: "job1",
  attempt: 1,
  url: "https://www.tiktok.com/@a/video/1",
  maxAudioSeconds: 1800,
  leaseSeconds: 1200,
};

describe("processJob", () => {
  let convex: FakeConvex;
  let events: JobEvent[];

  beforeEach(async () => {
    convex = await startFakeConvex();
    events = [];
  });
  afterEach(() => convex.close());

  it("downloads, transcribes and completes the job", async () => {
    const log: string[] = [];
    const deps = makeDeps(
      testConfig(convex.url),
      stubRunner({ durationSeconds: 90, title: "A talk" }, log),
      ["Hello world."],
      events,
    );
    await processJob(deps, JOB);
    expect(log).toEqual(["yt-dlp probe", "yt-dlp run", "ffmpeg run"]);
    const [call] = convex.calls;
    expect(call?.path).toBe("/media/complete");
    expect(call?.auth).toBe("Bearer test-token");
    expect(call?.body).toMatchObject({
      jobId: "job1",
      attempt: 1,
      title: "A talk",
      text: "Hello world.",
      audioSeconds: 90,
      parts: 1,
      model: "whisper-1",
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      outcome: "completed",
      platform: "tiktok.com",
      parts: 1,
      audio_seconds: 90,
      error_type: "",
    });
  });

  it("fails a job that is longer than the limit before the download", async () => {
    const log: string[] = [];
    const deps = makeDeps(testConfig(convex.url), stubRunner({ durationSeconds: 1801 }, log), [], events);
    await processJob(deps, JOB);
    expect(log).toEqual(["yt-dlp probe"]);
    expect(convex.calls[0]?.path).toBe("/media/fail");
    expect(String(convex.calls[0]?.body["error"])).toContain("30 minutes");
    expect(events[0]).toMatchObject({ outcome: "failed", error_type: "too_long" });
  });

  it("reports a 403 or PO token error as clear text", async () => {
    const stderr = "ERROR: unable to download video data: HTTP Error 403: Forbidden";
    const deps = makeDeps(testConfig(convex.url), stubRunner({ downloadStderr: stderr }), [], events);
    await processJob(deps, JOB);
    expect(convex.calls[0]?.path).toBe("/media/fail");
    expect(String(convex.calls[0]?.body["error"])).toContain("blocked the download");
    expect(events[0]?.error_type).toBe("youtube_blocked");
  });

  it("fails when the audio has no speech", async () => {
    const deps = makeDeps(testConfig(convex.url), stubRunner({}), [""], events);
    await processJob(deps, JOB);
    expect(convex.calls[0]?.path).toBe("/media/fail");
    expect(events[0]?.error_type).toBe("no_speech");
  });

  it("fails when a part is over the size limit", async () => {
    const config = testConfig(convex.url);
    const deps = makeDeps(config, stubRunner({ partBytes: config.maxPartBytes + 1 }), ["x"], events);
    await processJob(deps, JOB);
    expect(events[0]?.error_type).toBe("too_big");
  });

  it("marks a stale answer from Convex", async () => {
    convex.reply = { status: "stale" };
    const deps = makeDeps(testConfig(convex.url), stubRunner({}), ["Hi."], events);
    await processJob(deps, JOB);
    expect(events[0]).toMatchObject({ outcome: "stale", convex_status: "stale" });
  });

  it("logs report_failed when Convex is unreachable", async () => {
    const config = testConfig("http://127.0.0.1:1");
    const deps = makeDeps(config, stubRunner({}), ["Hi."], events);
    await processJob(deps, JOB);
    expect(events[0]?.outcome).toBe("report_failed");
  });
});
