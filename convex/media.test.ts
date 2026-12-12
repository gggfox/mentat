// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { DocumentStatus } from "./library/document";
import { MEDIA_CONFIG, MediaJobStatus, monthlyLimitError, sttCostUsd } from "./library/media";
import { UsageKind } from "./library/usage";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const USER = "admin-user";
const TOKEN = "t".repeat(40);

type Convex = ReturnType<typeof convexTest>;
type Claimed = { jobId: string; attempt: number; url: string; maxAudioSeconds: number };

const stt = vi.fn<(url: string) => Promise<{ text: string; audioSeconds: number }>>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("MEDIA_WORKER_TOKEN", TOKEN);
  stt.mockReset();
  stt.mockResolvedValue({ text: "Hello from the podcast.", audioSeconds: 600 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

function call(t: Convex, path: string, body: unknown, token: string | null = TOKEN) {
  return t.fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
}

async function claim(t: Convex): Promise<Claimed | null> {
  const response = await call(t, "/media/claim", {});
  expect(response.status).toBe(200);
  return (await response.json()).job;
}

function completeBody(job: Claimed, text: string, audioSeconds: number) {
  return {
    jobId: job.jobId,
    attempt: job.attempt,
    title: "Episode 1",
    text,
    audioSeconds,
    parts: 1,
    model: "whisper-1",
    sttMs: 1200,
    totalMs: 5000,
  };
}

async function runFakeWorker(t: Convex): Promise<Response | null> {
  const job = await claim(t);
  if (!job) return null;
  const result = await stt(job.url);
  return await call(t, "/media/complete", completeBody(job, result.text, result.audioSeconds));
}

async function addDocument(t: Convex, url = "https://www.tiktok.com/@a/video/1"): Promise<Id<"documents">> {
  return await t.run(
    async (ctx) =>
      await ctx.db.insert("documents", {
        userId: USER,
        url,
        cleanUrl: url,
        kind: "blockedLink",
        status: DocumentStatus.Pending,
      }),
  );
}

async function enqueue(t: Convex, documentId: Id<"documents">) {
  return await t.mutation(internal.media.enqueue, { documentId });
}

const documentOf = (t: Convex, id: Id<"documents">) => t.run(async (ctx) => await ctx.db.get(id));
const sttEvents = (t: Convex) =>
  t.run(async (ctx) => (await ctx.db.query("usageEvents").collect()).filter((e) => e.kind === UsageKind.Stt));

describe("media worker routes", () => {
  it("refuse a missing or wrong token", async () => {
    const t = convexTest(schema, modules);
    expect((await call(t, "/media/claim", {}, null)).status).toBe(401);
    expect((await call(t, "/media/claim", {}, "x".repeat(40))).status).toBe(401);
    expect((await call(t, "/media/fail", {}, "x")).status).toBe(401);
  });

  it("refuse every request when the secret is not set", async () => {
    vi.stubEnv("MEDIA_WORKER_TOKEN", "");
    const t = convexTest(schema, modules);
    expect((await call(t, "/media/claim", {})).status).toBe(401);
  });

  it("return no job when the queue is empty", async () => {
    const t = convexTest(schema, modules);
    expect(await claim(t)).toBeNull();
  });

  it("refuse a bad body", async () => {
    const t = convexTest(schema, modules);
    expect((await call(t, "/media/complete", { jobId: "x" })).status).toBe(400);
    const response = await t.fetch("/media/fail", {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}` },
      body: "not json",
    });
    expect(response.status).toBe(400);
  });
});

describe("a job from the queue to a transcript", () => {
  it("makes the Document text, and records the cost that Convex calculates", async () => {
    const t = convexTest(schema, modules);
    const documentId = await addDocument(t);
    expect((await enqueue(t, documentId)).status).toBe("queued");

    const response = await runFakeWorker(t);
    expect(response?.status).toBe(200);
    expect(await response?.json()).toEqual({ status: "completed" });
    expect(stt).toHaveBeenCalledWith("https://www.tiktok.com/@a/video/1");

    const document = await documentOf(t, documentId);
    expect(document?.title).toBe("Episode 1");
    expect(document?.textFileId).toBeDefined();
    const events = await sttEvents(t);
    expect(events).toHaveLength(1);
    expect(events[0]?.costUsd).toBeCloseTo(sttCostUsd(600));
    expect(events[0]?.costUsd).toBeCloseTo(0.06);
    const jobs = await t.run(async (ctx) => await ctx.db.query("mediaJobs").collect());
    expect(jobs[0]?.status).toBe(MediaJobStatus.Done);
  });

  it("ignores a repeated complete call", async () => {
    const t = convexTest(schema, modules);
    await enqueue(t, await addDocument(t));
    const job = await claim(t);
    if (!job) throw new Error("no job");
    const body = completeBody(job, "Text", 60);
    expect(await (await call(t, "/media/complete", body)).json()).toEqual({ status: "completed" });
    expect(await (await call(t, "/media/complete", body)).json()).toEqual({ status: "duplicate" });
    expect(await sttEvents(t)).toHaveLength(1);
    expect(await claim(t)).toBeNull();
  });

  it("rejects audio over the limit of the job", async () => {
    const t = convexTest(schema, modules);
    await enqueue(t, await addDocument(t));
    const job = await claim(t);
    if (!job) throw new Error("no job");
    const response = await call(t, "/media/complete", completeBody(job, "Text", MEDIA_CONFIG.maxAudioSeconds + 1));
    expect(response.status).toBe(400);
    expect(await sttEvents(t)).toHaveLength(0);
  });

  it("fails the Document when the worker reports a failure, once", async () => {
    const t = convexTest(schema, modules);
    const documentId = await addDocument(t);
    await enqueue(t, documentId);
    const job = await claim(t);
    if (!job) throw new Error("no job");
    const body = { jobId: job.jobId, attempt: job.attempt, error: "HTTP 403 from the platform" };
    expect(await (await call(t, "/media/fail", body)).json()).toEqual({ status: "failed" });
    expect(await (await call(t, "/media/fail", body)).json()).toEqual({ status: "duplicate" });
    expect(await documentOf(t, documentId)).toMatchObject({
      status: DocumentStatus.Failed,
      error: "HTTP 403 from the platform",
    });
  });
});

describe("fallback of a failed job", () => {
  it("reads the note and the preview of a blocked link with a note, and keeps the job error", async () => {
    const t = convexTest(schema, modules);
    const documentId = await addDocument(t);
    await t.run(async (ctx) => await ctx.db.patch(documentId, { note: "recipe idea" }));
    await enqueue(t, documentId);
    const job = await claim(t);
    if (!job) throw new Error("no job");
    await call(t, "/media/fail", { jobId: job.jobId, attempt: job.attempt, error: "HTTP 403" });
    expect(await documentOf(t, documentId)).toMatchObject({ status: DocumentStatus.Pending });
    const [stored] = await t.run(async (ctx) => await ctx.db.query("mediaJobs").collect());
    expect(stored).toMatchObject({ status: MediaJobStatus.Failed, error: "HTTP 403" });
  });
});

describe("leases and attempts", () => {
  it("gives an expired job to the worker again and refuses the old attempt", async () => {
    const t = convexTest(schema, modules);
    const documentId = await addDocument(t);
    await enqueue(t, documentId);
    const first = await claim(t);
    if (!first) throw new Error("no job");
    expect(await claim(t)).toBeNull();

    vi.advanceTimersByTime(MEDIA_CONFIG.leaseMs + 1000);
    const second = await claim(t);
    expect(second).toMatchObject({ jobId: first.jobId, attempt: 2 });

    const late = await call(t, "/media/complete", completeBody(first, "Old text", 60));
    expect(await late.json()).toEqual({ status: "stale" });
    expect(await sttEvents(t)).toHaveLength(0);
    expect((await documentOf(t, documentId))?.textFileId).toBeUndefined();

    if (!second) throw new Error("no job");
    expect(await (await call(t, "/media/complete", completeBody(second, "Text", 60))).json()).toEqual({
      status: "completed",
    });
  });

  it("fails the job after the maximum attempts", async () => {
    const t = convexTest(schema, modules);
    const documentId = await addDocument(t);
    await enqueue(t, documentId);
    for (let attempt = 1; attempt <= MEDIA_CONFIG.maxAttempts; attempt++) {
      expect((await claim(t))?.attempt).toBe(attempt);
      vi.advanceTimersByTime(MEDIA_CONFIG.leaseMs + 1000);
    }
    expect(await claim(t)).toBeNull();
    const document = await documentOf(t, documentId);
    expect(document?.status).toBe(DocumentStatus.Failed);
    expect(document?.error).toContain(`${MEDIA_CONFIG.maxAttempts} attempts`);
  });

  it("fails a job whose Document was deleted", async () => {
    const t = convexTest(schema, modules);
    const documentId = await addDocument(t);
    await enqueue(t, documentId);
    await t.run(async (ctx) => await ctx.db.delete(documentId));
    expect(await claim(t)).toBeNull();
    const jobs = await t.run(async (ctx) => await ctx.db.query("mediaJobs").collect());
    expect(jobs[0]?.status).toBe(MediaJobStatus.Failed);
  });
});

describe("limits", () => {
  it("refuses a job over the monthly cost limit and fails its Document", async () => {
    const t = convexTest(schema, modules);
    const spent = MEDIA_CONFIG.monthlyLimitUsd - 0.1;
    await t.run(async (ctx) => {
      await ctx.db.insert("usageEvents", {
        userId: USER,
        kind: UsageKind.Stt,
        model: "whisper-1",
        tokens: 0,
        costUsd: spent,
        costIsEstimate: true,
        requests: 1,
        embedMs: 0,
        totalMs: 0,
        chunkCount: 0,
      });
    });
    const documentId = await addDocument(t);
    await enqueue(t, documentId);
    expect(await claim(t)).toBeNull();
    expect(await documentOf(t, documentId)).toMatchObject({
      status: DocumentStatus.Failed,
      error: monthlyLimitError(spent),
    });
  });

  it("counts only the spend of the current month", async () => {
    const t = convexTest(schema, modules);
    vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
    await t.run(async (ctx) => {
      await ctx.db.insert("usageEvents", {
        userId: USER,
        kind: UsageKind.Stt,
        model: "whisper-1",
        tokens: 0,
        costUsd: MEDIA_CONFIG.monthlyLimitUsd,
        costIsEstimate: true,
        requests: 1,
        embedMs: 0,
        totalMs: 0,
        chunkCount: 0,
      });
    });
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    await enqueue(t, await addDocument(t));
    expect(await claim(t)).not.toBeNull();
  });

  it("limits the active jobs of a user and gives one job to a Document", async () => {
    const t = convexTest(schema, modules);
    const first = await addDocument(t, "https://www.tiktok.com/@a/video/0");
    const result = await enqueue(t, first);
    expect(await enqueue(t, first)).toEqual({
      status: "existing",
      jobId: "jobId" in result ? result.jobId : undefined,
    });
    for (let i = 1; i < MEDIA_CONFIG.maxActiveJobsPerUser; i++) {
      expect((await enqueue(t, await addDocument(t, `https://www.tiktok.com/@a/video/${i}`))).status).toBe("queued");
    }
    const extra = await addDocument(t, "https://www.tiktok.com/@a/video/99");
    expect((await enqueue(t, extra)).status).toBe("limit");
  });

  it("deletes the jobs with the Document", async () => {
    const t = convexTest(schema, modules);
    const documentId = await addDocument(t);
    await enqueue(t, documentId);
    await t.run(async (ctx) => {
      const { deleteMediaJobs } = await import("./media");
      await deleteMediaJobs(ctx, documentId);
    });
    expect(await t.run(async (ctx) => await ctx.db.query("mediaJobs").collect())).toEqual([]);
  });
});
