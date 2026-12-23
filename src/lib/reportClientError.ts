import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { nowMs } from "../../convex/lib/time";
import { scrubText } from "@/lib/analytics/scrub";
import { callerKey, createReportLimiter } from "@/lib/reportLimiter";

const reportSchema = z.object({
  reference: z.string().max(12),
  name: z.string().max(60),
  message: z.string().max(200),
  path: z.string().max(100),
});

const allowReport = createReportLimiter();

export const reportClientError = createServerFn({ method: "POST" })
  .validator((data: unknown) => reportSchema.parse(data))
  .handler(({ data }) => {
    if (!allowReport(nowMs(), callerKey(getRequestHeader("x-forwarded-for")))) return { recorded: false };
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
