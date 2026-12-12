import { createFileRoute } from "@tanstack/react-router";
import { healthResponse, readRelease } from "@/lib/health";

export const Route = createFileRoute("/healthz")({
  server: {
    handlers: {
      GET: ({ request }) => healthResponse(readRelease(), request.method),
      HEAD: ({ request }) => healthResponse(readRelease(), request.method),
    },
  },
});
