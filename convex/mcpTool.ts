import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { ActionCtx } from "./_generated/server";

export type McpToolContext = { ctx: ActionCtx; userId: string };

export type McpTool = {
  name: string;
  register: (server: McpServer, context: McpToolContext) => void;
};

/** An error that the tool throws goes to the client as a tool error. */
export function defineTool<Shape extends z.ZodRawShape>(tool: {
  name: string;
  description: string;
  inputSchema: Shape;
  run: (
    args: z.infer<z.ZodObject<Shape>>,
    context: McpToolContext
  ) => Promise<unknown>;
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
          content: [
            {
              type: "text",
              text: JSON.stringify(
                await tool.run(schema.parse(args), context)
              ),
            },
          ],
        })
      );
    },
  };
}
