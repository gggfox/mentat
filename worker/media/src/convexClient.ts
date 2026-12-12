import type { Config } from "./config.ts";

export type ClaimedJob = {
  jobId: string;
  attempt: number;
  url: string;
  maxAudioSeconds: number;
  leaseSeconds: number;
};

export type CompleteBody = {
  jobId: string;
  attempt: number;
  title: string;
  text: string;
  audioSeconds: number;
  parts: number;
  model: string;
  sttMs: number;
  totalMs: number;
};

export type FailBody = { jobId: string; attempt: number; error: string };

export type ConvexApi = {
  claim(signal?: AbortSignal): Promise<ClaimedJob | null>;
  complete(body: CompleteBody): Promise<string>;
  fail(body: FailBody): Promise<string>;
};

const REQUEST_TIMEOUT_MS = 30_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function parseClaim(body: unknown): ClaimedJob | null {
  if (!isRecord(body) || !("job" in body)) throw new Error("The claim response has no job field.");
  const job = body["job"];
  if (job === null) return null;
  if (!isRecord(job)) throw new Error("The claim response job is not an object.");
  const { jobId, attempt, url, maxAudioSeconds, leaseSeconds } = job;
  if (typeof jobId !== "string" || typeof url !== "string") throw new Error("The claim response job is incomplete.");
  if (typeof attempt !== "number" || typeof maxAudioSeconds !== "number" || typeof leaseSeconds !== "number") {
    throw new Error("The claim response job is incomplete.");
  }
  return { jobId, attempt, url, maxAudioSeconds, leaseSeconds };
}

function statusOf(body: unknown): string {
  return isRecord(body) && typeof body["status"] === "string" ? body["status"] : "unknown";
}

export function makeConvexApi(config: Config, fetchImpl: typeof fetch = fetch): ConvexApi {
  async function post(path: string, body: object, signal?: AbortSignal): Promise<unknown> {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const response = await fetchImpl(`${config.siteUrl}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    });
    if (!response.ok) throw new Error(`POST ${path} returned HTTP status ${response.status}.`);
    return await response.json();
  }
  return {
    claim: async (signal) => parseClaim(await post("/media/claim", {}, signal)),
    complete: async (body) => statusOf(await post("/media/complete", body)),
    fail: async (body) => statusOf(await post("/media/fail", body)),
  };
}
