import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { nowMs } from "../../convex/lib/time";
import { scrubText } from "@/lib/analytics/scrub";

const WINDOW_MS = 60_000;
const MAX_REPORTS_PER_WINDOW = 20;

const reportSchema = z.object({
  reference: z.string().max(12),
  name: z.string().max(60),
  message: z.string().max(200),
  path: z.string().max(100),
});

const bucket = { startedAt: 0, count: 0 };

export function allowReport(now: number): boolean {
  if (now - bucket.startedAt >= WINDOW_MS) {
    bucket.startedAt = now;
    bucket.count = 0;
  }
  bucket.count += 1;
  return bucket.count <= MAX_REPORTS_PER_WINDOW;
}

export const reportClientError = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => reportSchema.parse(data))
  .handler(({ data }) => {
    if (!allowReport(nowMs())) return { recorded: false };
    console.error(
      JSON.stringify({
        wide_event: 1,
        service: "mentat-web",
        kind: "client_error",
        reference: data.reference,
        error: { name: data.name, message: scrubText(data.message) },
        path: data.path,
      }),
    );
    return { recorded: true };
  });
