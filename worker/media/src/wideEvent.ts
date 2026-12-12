export type JobEvent = {
  event: "media_job";
  job_id: string;
  attempt: number;
  platform: string;
  audio_seconds: number;
  parts: number;
  stt_ms: number;
  total_ms: number;
  outcome: "completed" | "failed" | "stale" | "report_failed";
  error_type: string;
  convex_status: string;
};

export type EmitEvent = (event: JobEvent) => void;

export const emitToConsole: EmitEvent = (event) => {
  console.log(JSON.stringify(event));
};

export function platformOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^(www|m|vm|vt)\./, "");
  } catch {
    return "unknown";
  }
}
