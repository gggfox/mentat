import { z } from "zod";
import { internal } from "../_generated/api";
import type { ActionCtx } from "../_generated/server";
import { defineTool, type McpTool } from "../mcpTool";
import { DIAGRAM_FORMAT, DIAGRAM_LIMITS, DiagramError, checkScene, sceneFromSvg, sceneToSvg } from "./diagramScene";

const factId = z.string().optional().describe("The Fact ID. Give factId or documentId, not both.");
const documentId = z.string().optional().describe("The ID of a written Document. Give factId or documentId, not both.");
const field = z
  .enum(["front", "back", "explanation", "body"])
  .optional()
  .describe(
    "The text that holds the diagram. A Fact has front, back and explanation. A written Document has body. The default is back, explanation for a Multiple choice Fact, and body for a Document.",
  );
const storageId = z.string().min(1).describe("The storageId of the diagram, from list_diagrams.");
const alt = z
  .string()
  .trim()
  .max(DIAGRAM_LIMITS.maxAltLength)
  .describe("A short text that describes the diagram. The app shows it as the alt text.");

const element = z
  .looseObject({ id: z.string().min(1), type: z.string().min(1), x: z.number(), y: z.number() })
  .describe("One Excalidraw element. Shapes use x, y, width and height. Lines and arrows use points.");
const scene = z
  .object({ elements: z.array(element).min(1).max(DIAGRAM_LIMITS.maxElements) })
  .describe(
    `The scene: ${DIAGRAM_FORMAT} elements JSON. It has ${DIAGRAM_LIMITS.maxElements} elements at most and ${DIAGRAM_LIMITS.maxSceneBytes / 1000} kB at most.`,
  );

type Target = { factId?: string | undefined; documentId?: string | undefined; field?: string | undefined };

function targetArgs({ factId, documentId, field }: Target) {
  return {
    ...(factId === undefined ? {} : { factId }),
    ...(documentId === undefined ? {} : { documentId }),
    ...(field === undefined ? {} : { field }),
  };
}

const listDiagrams = defineTool({
  name: "list_diagrams",
  description:
    "Lists the diagrams in a Fact or in a written Document. Each diagram has storageId, alt and field. Use get_diagram to read one.",
  inputSchema: { factId, documentId },
  run: async (args, { ctx, userId }) => ({
    format: DIAGRAM_FORMAT,
    diagrams: await ctx.runQuery(internal.diagrams.listForUser, { userId, ...targetArgs(args) }),
  }),
});

const getDiagram = defineTool({
  name: "get_diagram",
  description: `Reads the scene of a diagram: ${DIAGRAM_FORMAT} elements JSON. Give factId or documentId to get the alt text too.`,
  inputSchema: { storageId, factId, documentId },
  run: async ({ storageId, ...args }, { ctx, userId }) => {
    const info = await ctx.runQuery(internal.diagrams.readInfoForUser, { userId, storageId, ...targetArgs(args) });
    if (info.size > DIAGRAM_LIMITS.maxReadBytes) throw new Error(DiagramError.FileTooLarge);
    const blob = await ctx.storage.get(info.storageId);
    if (!blob) throw new Error(DiagramError.FileMissing);
    return { format: DIAGRAM_FORMAT, storageId, alt: info.alt, scene: sceneFromSvg(await blob.text()) };
  },
});

async function attach(
  ctx: ActionCtx,
  userId: string,
  input: Target & { alt: string; scene: z.infer<typeof scene>; replaceStorageId?: string },
) {
  const { scene: next, alt: text, replaceStorageId, ...target } = input;
  checkScene(next);
  const args = { userId, ...targetArgs(target), ...(replaceStorageId === undefined ? {} : { replaceStorageId }) };
  await ctx.runQuery(internal.diagrams.checkTargetForUser, args);
  const stored = await ctx.storage.store(new Blob([sceneToSvg(next)], { type: "image/svg+xml" }));
  try {
    const result = await ctx.runMutation(internal.diagrams.attachForUser, {
      ...args,
      storageId: stored,
      alt: text,
    });
    if (result.rejected) throw new Error(result.reason);
    return { format: DIAGRAM_FORMAT, storageId: result.storageId, field: result.field, link: result.link };
  } catch (error) {
    await ctx.storage.delete(stored).catch(() => undefined);
    throw error;
  }
}

const createDiagram = defineTool({
  name: "create_diagram",
  description:
    "Makes a diagram and adds it at the end of a Fact text or a written Document. Returns the new storageId and the Markdown link. The user can open the diagram in the app and edit it.",
  inputSchema: { factId, documentId, field, alt, scene },
  run: async (args, { ctx, userId }) => await attach(ctx, userId, args),
});

const updateDiagram = defineTool({
  name: "update_diagram",
  description:
    "Replaces a diagram with a new scene. It stores a new file and changes the link in the Fact or the Document. The old file stays until the cleanup removes it. If you do not give alt, the old alt stays.",
  inputSchema: { factId, documentId, storageId, scene, alt: alt.optional() },
  run: async ({ storageId, alt: newAlt, ...args }, { ctx, userId }) => {
    const old = await ctx.runQuery(internal.diagrams.readInfoForUser, { userId, storageId, ...targetArgs(args) });
    return await attach(ctx, userId, { ...args, alt: newAlt ?? old.alt ?? "Diagram", replaceStorageId: storageId });
  },
});

export const diagramTools: McpTool[] = [listDiagrams, getDiagram, createDiagram, updateDiagram];
