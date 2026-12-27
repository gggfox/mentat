import type { z } from "zod";
import { internal } from "./_generated/api";
import type { ActionCtx } from "./_generated/server";
import { hashAccessToken } from "./accessTokens";
import type { McpCaller } from "./mcpTool";
import { enrich, outcomeOfStatus, withWideEvent } from "./wideEvent";

export const MAX_SHARE_BODY_BYTES = 8192;

export type ShareRequest<T> =
  { ok: true; userId: string; caller: McpCaller; body: T } | { ok: false; response: Response };

function bearerToken(request: Request): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get("Authorization") ?? "");
  return match?.[1] ?? null;
}

export function json(status: number, body: Record<string, unknown>, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

type BodyResult<T> = { ok: true; body: T } | { ok: false; response: Response };

async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<BodyResult<T>> {
  const declared = Number(request.headers.get("Content-Length") ?? "0");
  if (declared > MAX_SHARE_BODY_BYTES) return { ok: false, response: json(413, { error: "body too large" }) };
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_SHARE_BODY_BYTES) {
    return { ok: false, response: json(413, { error: "body too large" }) };
  }
  let raw: unknown = null;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, response: json(400, { error: "body must be JSON" }) };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { ok: false, response: json(400, { error: "invalid body" }) };
  return { ok: true, body: parsed.data };
}

export async function readShareRequest<T>(
  ctx: ActionCtx,
  request: Request,
  schema: z.ZodType<T>,
): Promise<ShareRequest<T>> {
  const unauthorized = () => json(401, { error: "unauthorized" }, { "WWW-Authenticate": "Bearer" });
  const token = bearerToken(request);
  if (!token) return { ok: false, response: unauthorized() };
  const check = await ctx.runMutation(internal.accessTokens.authenticateAndRecordUse, {
    tokenHash: await hashAccessToken(token),
  });
  if (check.status === "unknown") return { ok: false, response: unauthorized() };
  if (check.status === "notAdmin") return { ok: false, response: json(403, { error: "forbidden" }) };
  enrich({ user: { id: check.userId } });

  const read = await readBody(request, schema);
  return read.ok ? { ok: true, userId: check.userId, caller: check.caller, body: read.body } : read;
}

export function withRouteEvent(name: string, request: Request, handle: () => Promise<Response>): Promise<Response> {
  return withWideEvent(
    { kind: "http", function: name },
    async () => {
      enrich({ http: { method: request.method, route: `/${name}` } });
      const response = await handle();
      enrich({ http: { status_code: response.status } });
      return response;
    },
    (response) => outcomeOfStatus(response.status),
  );
}
