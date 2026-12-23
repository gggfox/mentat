import { z } from "zod";
import { internal } from "../_generated/api";
import { defineTool, type McpTool } from "../mcpTool";
import { LINK_QUEUE_LIMITS, LinkStatus } from "./linkQueue";

const itemId = z.string().describe("The ID of the Link queue item, from list_queue.");

const listQueue = defineTool({
  name: "list_queue",
  description:
    "Lists the links that the user saved to make Facts from. With the status queued or inProgress, the oldest link is first. Otherwise the newest link is first.",
  inputSchema: {
    status: z.enum(LinkStatus).optional().describe("Keeps only the links with this status."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(LINK_QUEUE_LIMITS.listItems)
      .default(LINK_QUEUE_LIMITS.toolListItems)
      .describe(`The maximum count of links. The default is ${LINK_QUEUE_LIMITS.toolListItems}.`),
  },
  run: async ({ status, limit }, { ctx, userId }) =>
    await ctx.runQuery(internal.linkQueue.listForUser, {
      userId,
      limit,
      ...(status === undefined ? {} : { status }),
    }),
});

const startQueueItem = defineTool({
  name: "start_queue_item",
  description: `Starts a queued link, so that no other agent takes it. Returns the link with its note. End it with finish_queue_item or fail_queue_item in ${LINK_QUEUE_LIMITS.staleHours} hours, or it goes back to queued.`,
  inputSchema: { id: itemId },
  run: async ({ id }, { ctx, userId }) => await ctx.runMutation(internal.linkQueue.startForUser, { userId, id }),
});

const finishQueueItem = defineTool({
  name: "finish_queue_item",
  description: "Sets a link in progress to done and links the Facts that you made from it.",
  inputSchema: {
    id: itemId,
    factIds: z
      .array(z.string())
      .max(LINK_QUEUE_LIMITS.factIds)
      .describe(`The IDs from create_fact. ${LINK_QUEUE_LIMITS.factIds} IDs at most.`),
  },
  run: async ({ id, factIds }, { ctx, userId }) => ({
    id: await ctx.runMutation(internal.linkQueue.finishForUser, { userId, id, factIds }),
    status: LinkStatus.Done,
  }),
});

const failQueueItem = defineTool({
  name: "fail_queue_item",
  description: "Sets a link in progress to failed. The user reads the error in the app and can try the link again.",
  inputSchema: {
    id: itemId,
    error: z.string().trim().min(1).max(LINK_QUEUE_LIMITS.errorLength).describe("The cause of the failure."),
  },
  run: async ({ id, error }, { ctx, userId }) => ({
    id: await ctx.runMutation(internal.linkQueue.failForUser, { userId, id, error }),
    status: LinkStatus.Failed,
  }),
});

export const linkQueueTools: McpTool[] = [listQueue, startQueueItem, finishQueueItem, failQueueItem];
