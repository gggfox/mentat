import type { z } from "zod";
import { internal } from "./_generated/api";
import { type ActionCtx, httpAction } from "./_generated/server";
import { convexEnv } from "./env";
import { MEDIA_CONFIG } from "./library/media";
import { claimBodySchema, completeBodySchema, failBodySchema, tokenMatches } from "./library/mediaWire";
import { enrich, outcomeOfStatus, withWideEvent } from "./wideEvent";

function json(status: number, body: Record<string, unknown>, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

const UNAUTHORIZED = () => json(401, { error: "unauthorized" }, { "WWW-Authenticate": "Bearer" });

async function authorized(request: Request): Promise<boolean> {
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get("Authorization") ?? "");
  if (!match?.[1]) return false;
  let expected: string;
  try {
    expected = convexEnv("MEDIA_WORKER_TOKEN").MEDIA_WORKER_TOKEN;
  } catch {
    enrich({ skipped: "worker_not_configured" });
    return false;
  }
  return await tokenMatches(match[1], expected);
}

async function readJson<S extends z.ZodType>(request: Request, schema: S): Promise<z.output<S> | Response> {
  const declared = Number(request.headers.get("Content-Length") ?? "0");
  if (declared > MEDIA_CONFIG.maxBodyBytes) return json(413, { error: "body too large" });
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MEDIA_CONFIG.maxBodyBytes) return json(413, { error: "body too large" });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json(400, { error: "body must be JSON" });
  }
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : json(400, { error: "invalid body" });
}

function route(name: string, handle: (ctx: ActionCtx, request: Request) => Promise<Response>) {
  return httpAction((ctx, request) =>
    withWideEvent(
      { kind: "http", function: `media:${name}` },
      async () => {
        enrich({ http: { method: request.method, route: `/media/${name}` } });
        const response = (await authorized(request)) ? await handle(ctx, request) : UNAUTHORIZED();
        enrich({ http: { status_code: response.status } });
        return response;
      },
      (response) => outcomeOfStatus(response.status),
    ),
  );
}

export const mediaClaim = route("claim", async (ctx, request) => {
  const body = await readJson(request, claimBodySchema);
  if (body instanceof Response) return body;
  return json(200, await ctx.runMutation(internal.media.claim, {}));
});

export const mediaComplete = route("complete", async (ctx, request) => {
  const body = await readJson(request, completeBodySchema);
  if (body instanceof Response) return body;
  const { text, ...rest } = body;
  const textFileId = await ctx.storage.store(new Blob([text], { type: "text/plain; charset=utf-8" }));
  return json(200, await ctx.runMutation(internal.media.complete, { ...rest, textFileId }));
});

export const mediaFail = route("fail", async (ctx, request) => {
  const body = await readJson(request, failBodySchema);
  if (body instanceof Response) return body;
  return json(200, await ctx.runMutation(internal.media.fail, body));
});
