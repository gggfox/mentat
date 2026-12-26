import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { ConvexError } from "convex/values";
import { z } from "zod";
import type { Id } from "./_generated/dataModel";
import type { ActionCtx } from "./_generated/server";

export type McpCaller =
  | { kind: "accessToken"; id: Id<"accessTokens">; name: string }
  | { kind: "oauthGrant"; id: Id<"oauthGrants">; clientName: string };

export type McpToolContext = { ctx: ActionCtx; userId: string; caller: McpCaller };

export type McpTool = {
  name: string;
  register: (server: McpServer, context: McpToolContext) => void;
};

export class McpContent {
  constructor(readonly blocks: CallToolResult["content"]) {}
}

function contentOf(result: unknown): CallToolResult["content"] {
  return result instanceof McpContent ? result.blocks : [{ type: "text", text: JSON.stringify(result) }];
}

async function withClearError<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof ConvexError && typeof error.data === "string") throw new Error(error.data);
    throw error;
  }
}

/** An error that the tool throws goes to the client as a tool error. */
export function defineTool<Shape extends z.ZodRawShape>(tool: {
  name: string;
  description: string;
  inputSchema: Shape;
  run: (args: z.infer<z.ZodObject<Shape>>, context: McpToolContext) => Promise<unknown>;
}): McpTool {
  return {
    name: tool.name,
    register: (server, context) => {
      const schema = z.object(tool.inputSchema);
      const inputSchema: z.ZodRawShape = tool.inputSchema;
      server.registerTool(
        tool.name,
        { description: tool.description, inputSchema },
        // The SDK cannot keep the generic shape type, so the tool parses the args again.
        async (args): Promise<CallToolResult> => ({
          content: contentOf(await withClearError(tool.run(schema.parse(args), context))),
        }),
      );
    },
  };
}
