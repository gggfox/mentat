import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { internal } from "./_generated/api";
import { z } from "zod";
import { type ActionCtx, httpAction } from "./_generated/server";
import { type AccessTokenCheck, hashAccessToken } from "./accessTokens";
import { bookmarkTools } from "./bookmarks/mcpTools";
import { convexEnv } from "./env";
import { tripTools } from "./groceries/mcpTools";
import { diagramTools } from "./library/diagramMcpTools";
import { libraryTools } from "./library/mcpTools";
import { archiveTools } from "./review/archiveMcpTools";
import { linkQueueTools } from "./review/linkQueueMcpTools";
import { factTools } from "./review/mcpTools";
import { studyTools } from "./study/mcpTools";
import type { McpTool, McpToolContext } from "./mcpTool";
import { bearerChallenge, mcpResource } from "./oauth/protocol";
import { enrich, outcomeOfStatus, withWideEvent } from "./wideEvent";

const rpcSchema = z.object({
  method: z.string().max(64),
  params: z.object({ name: z.string().max(64).optional() }).optional(),
});

const TOOLS: McpTool[] = [
  ...libraryTools,
  ...factTools,
  ...archiveTools,
  ...linkQueueTools,
  ...tripTools,
  ...diagramTools,
  ...bookmarkTools,
  ...studyTools,
];

/** Makes a new server for each request. Convex keeps no state between requests. */
function createServer(context: McpToolContext): McpServer {
  const server = new McpServer({ name: "mentat", version: "1.0.0" });
  for (const tool of TOOLS) tool.register(server, context);
  return server;
}

function bearerToken(request: Request): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get("Authorization") ?? "");
  return match?.[1] ?? null;
}

function jsonError(status: number, error: string, challenge?: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...(challenge ? { "WWW-Authenticate": challenge } : {}),
    },
  });
}

type BearerCheck = AccessTokenCheck | { status: "wrongAudience" };

async function authenticate(ctx: ActionCtx, token: string, siteUrl: string): Promise<BearerCheck> {
  const tokenHash = await hashAccessToken(token);
  const personal = await ctx.runMutation(internal.accessTokens.authenticateAndRecordUse, { tokenHash });
  if (personal.status !== "unknown") {
    enrich({ mcp: { auth: "access_token" } });
    return personal;
  }
  enrich({ mcp: { auth: "oauth" } });
  return await ctx.runMutation(internal.oauth.store.authenticate, { tokenHash, resource: mcpResource(siteUrl) });
}

async function rpcFields(request: Request): Promise<{ rpc_method?: string; tool?: string }> {
  const body: unknown = await request
    .clone()
    .json()
    .catch(() => null);
  const parsed = rpcSchema.safeParse(body);
  if (!parsed.success) return {};
  return { rpc_method: parsed.data.method, tool: parsed.data.params?.name };
}

export const mcp = httpAction((ctx, request) =>
  withWideEvent(
    { kind: "http", function: "mcp" },
    async () => {
      enrich({ http: { method: request.method, route: "/mcp" } });
      const response = await handleMcp(ctx, request);
      enrich({ http: { status_code: response.status } });
      return response;
    },
    (response) => outcomeOfStatus(response.status),
  ),
);

async function handleMcp(ctx: ActionCtx, request: Request): Promise<Response> {
  const siteUrl = convexEnv("CONVEX_SITE_URL").CONVEX_SITE_URL;
  const token = bearerToken(request);
  if (!token) return jsonError(401, "unauthorized", bearerChallenge(siteUrl));
  const check = await authenticate(ctx, token, siteUrl);
  if (check.status === "unknown" || check.status === "wrongAudience") {
    return jsonError(401, "unauthorized", bearerChallenge(siteUrl, "invalid_token"));
  }
  if (check.status === "notAdmin") return jsonError(403, "forbidden");
  enrich({ user: { id: check.userId } });

  // No server-to-client stream: an HTTP action cannot keep a stream open.
  // The spec permits 405 for GET. DELETE ends a session, and we have none.
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  // Stateless mode with plain JSON responses: no session ID and no SSE stream.
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  enrich({ mcp: await rpcFields(request) });
  const server = createServer({ ctx, userId: check.userId, caller: check.caller });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
