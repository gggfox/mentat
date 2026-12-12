import { z } from "zod";
import { MEDIA_CONFIG } from "./media";

export const completeBodySchema = z.object({
  jobId: z.string().min(1).max(64),
  attempt: z.number().int().min(1),
  title: z.string().trim().min(1).max(MEDIA_CONFIG.maxTitleChars),
  text: z.string().trim().min(1).max(MEDIA_CONFIG.maxTextChars),
  audioSeconds: z.number().positive().max(MEDIA_CONFIG.maxAudioSeconds),
  parts: z.number().int().min(1).max(MEDIA_CONFIG.maxParts),
  model: z.string().min(1).max(100),
  sttMs: z.number().min(0),
  totalMs: z.number().min(0),
});

export const failBodySchema = z.object({
  jobId: z.string().min(1).max(64),
  attempt: z.number().int().min(1),
  error: z.string().trim().min(1).max(MEDIA_CONFIG.maxErrorChars),
});

export const claimBodySchema = z.object({}).strict();

export async function tokenMatches(given: string, expected: string): Promise<boolean> {
  const digest = async (text: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}
