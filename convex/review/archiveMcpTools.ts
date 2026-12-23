import { z } from "zod";
import { internal } from "../_generated/api";
import { defineTool, type McpTool } from "../mcpTool";
import { ARCHIVE_LIMITS } from "./archive";

const factId = z.string().describe("The Fact ID.");

const archiveFact = defineTool({
  name: "archive_fact",
  description: `Moves a Fact to the Archive. Its Cards are not Due while it is there. The user can restore it for ${ARCHIVE_LIMITS.keepDays} days, then the app deletes it. Returns the Fact with its archive state.`,
  inputSchema: {
    id: factId,
    reason: z
      .string()
      .trim()
      .min(1)
      .max(ARCHIVE_LIMITS.reasonLength)
      .describe("Why the Fact goes to the Archive. The user reads it in the app."),
  },
  run: async ({ id, reason }, { ctx, userId, caller }) => {
    await ctx.runMutation(internal.factArchive.archiveForUser, { userId, id, reason, by: caller });
    return await ctx.runQuery(internal.facts.getForUser, { userId, id });
  },
});

const listArchive = defineTool({
  name: "list_archive",
  description:
    "Lists the archived Facts of the user, the newest first. Each row has the reason, the client that archived the Fact, and the time when the app deletes it.",
  inputSchema: {
    limit: z
      .number()
      .int()
      .min(1)
      .max(ARCHIVE_LIMITS.pageSize)
      .default(ARCHIVE_LIMITS.toolPageSize)
      .describe(`The maximum count of Facts. The default is ${ARCHIVE_LIMITS.toolPageSize}.`),
  },
  run: async ({ limit }, { ctx, userId }) => await ctx.runQuery(internal.factArchive.listForUser, { userId, limit }),
});

const restoreFact = defineTool({
  name: "restore_fact",
  description:
    "Moves a Fact out of the Archive. The Fact keeps its Cards, their schedules and their Reviews. Returns the Fact.",
  inputSchema: { id: factId },
  run: async ({ id }, { ctx, userId }) => {
    await ctx.runMutation(internal.factArchive.restoreForUser, { userId, id });
    return await ctx.runQuery(internal.facts.getForUser, { userId, id });
  },
});

export const archiveTools: McpTool[] = [archiveFact, listArchive, restoreFact];
