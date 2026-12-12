import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import type { Config } from "./config.ts";
import { JobError } from "./errors.ts";

export type Transcribe = (file: string, signal: AbortSignal) => Promise<string>;

export function makeTranscriber(config: Config, fetchImpl: typeof fetch = fetch): Transcribe {
  return async (file, signal) => {
    const form = new FormData();
    form.set("model", config.sttModel);
    form.set("response_format", "json");
    form.set("file", new Blob([await readFile(file)], { type: "audio/mpeg" }), basename(file));
    let response: Response;
    try {
      response = await fetchImpl(config.sttUrl, {
        method: "POST",
        headers: { Authorization: `Bearer ${config.sttApiKey}` },
        body: form,
        signal,
      });
    } catch {
      throw new JobError("stt", "The speech-to-text request did not complete.");
    }
    if (!response.ok) throw new JobError("stt", `Speech to text failed with HTTP status ${response.status}.`);
    const body: unknown = await response.json().catch(() => null);
    const text = typeof body === "object" && body !== null && "text" in body ? body.text : null;
    if (typeof text !== "string") throw new JobError("stt", "Speech to text returned an unexpected body.");
    return text.trim();
  };
}
