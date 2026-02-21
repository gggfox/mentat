import { createFileRoute } from "@tanstack/react-router";
import { handler } from "@/lib/auth-server";

async function proxyAuth(request: Request) {
  const response = await handler(request);
  const cookies = response.headers.getSetCookie();

  if (cookies.length <= 1) return response;

  const { getRequest } = await import("@tanstack/react-start/server");
  const req = getRequest() as Request & {
    runtime?: { node?: { res?: { appendHeader(n: string, v: string): void } } };
  };
  const nodeRes = req.runtime?.node?.res;

  if (nodeRes) {
    for (const cookie of cookies) {
      nodeRes.appendHeader("set-cookie", cookie);
    }
  }

  const body = await response.arrayBuffer();
  const headers = new Headers();
  for (const [key, value] of response.headers.entries()) {
    if (key.toLowerCase() !== "set-cookie") {
      headers.set(key, value);
    }
  }

  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => proxyAuth(request),
      POST: ({ request }) => proxyAuth(request),
    },
  },
});
