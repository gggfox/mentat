// Spike for issue #4: an MCP server that runs as a Convex HTTP action.
// It is not production code. It has one test tool, `ping`.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { httpAction } from "./_generated/server";

/** Makes a new server for each request. Convex keeps no state between requests. */
function createServer(): McpServer {
  const server = new McpServer({ name: "mentat-spike", version: "0.0.1" });
  server.registerTool(
    "ping",
    {
      description: "Returns pong and the server time. Spike tool for issue #4.",
      inputSchema: { message: z.string().optional() },
    },
    async ({ message }) => ({
      content: [
        {
          type: "text",
          text: `pong${message ? `: ${message}` : ""} (${new Date().toISOString()})`,
        },
      ],
    })
  );
  return server;
}

/** Compares the Authorization header with the MCP_SPIKE_TOKEN environment variable. */
function isAuthorized(request: Request): boolean {
  const expected = process.env.MCP_SPIKE_TOKEN;
  if (!expected) return false;
  return request.headers.get("Authorization") === `Bearer ${expected}`;
}

export const mcp = httpAction(async (_ctx, request) => {
  if (!isAuthorized(request)) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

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
  const server = createServer();
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
});
