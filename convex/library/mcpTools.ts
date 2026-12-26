import { z } from "zod";
import { internal } from "../_generated/api";
import type { ActionCtx } from "../_generated/server";
import { DEFAULT_SEARCH_LIMIT, MAX_SEARCH_LIMIT, searchLibrary } from "../chunks";
import { ErrorMessage } from "../lib";
import { defineTool, type McpTool } from "../mcpTool";
import { MAX_TAG_LENGTH, MAX_TAGS } from "./tag";
import { DEFAULT_INTEREST_LIMIT, MAX_INTEREST_LIMIT } from "./interest";
import { splitSections } from "./chunker";
import { DocumentStatus, MAX_NOTE_LENGTH } from "./document";

export const LIBRARY_MCP_CONFIG = {
  maxFullTextBytes: 40_000,
  maxSectionChars: 40_000,
} as const;

const search = defineTool({
  name: "search",
  description:
    "Searches the Library of the user by exact words and by meaning. Returns Chunks, the best match first, each with its Document title, Section heading, link, score, and matchedBy (words, meaning or both). To find a term, send only the term.",
  inputSchema: {
    query: z.string().min(1).describe("The question or the words to find."),
    tags: z
      .array(z.string().min(1).max(MAX_TAG_LENGTH))
      .max(MAX_TAGS)
      .optional()
      .describe(
        "Tag names. Returns only Chunks of Documents that have all these Tags. The filter runs after the search. Use list_tags to see the Tags.",
      ),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_SEARCH_LIMIT)
      .optional()
      .describe(`The maximum count of Chunks. The default is ${DEFAULT_SEARCH_LIMIT}.`),
  },
  run: async ({ query, tags, limit }, { ctx, userId }) => await searchLibrary(ctx, userId, query, limit, tags),
});

const listTags = defineTool({
  name: "list_tags",
  description:
    "Lists the Tags of the user in alphabetical order. The Tags are the names that the tags argument of search accepts.",
  inputSchema: {},
  run: async (_args, { ctx, userId }) => await ctx.runQuery(internal.tags.listForUser, { userId }),
});

const getInterestProfile = defineTool({
  name: "get_interest_profile",
  description:
    "Gets the interest profile of the user: the Tags with the most Documents, the most Documents first. Each Tag has count and lastSavedAt (a time in milliseconds). It counts Document Tags only.",
  inputSchema: {
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_INTEREST_LIMIT)
      .optional()
      .describe(`The maximum count of Tags. The default is ${DEFAULT_INTEREST_LIMIT}.`),
  },
  run: async ({ limit }, { ctx, userId }) =>
    await ctx.runQuery(internal.tags.interestProfile, { userId, limit: limit ?? DEFAULT_INTEREST_LIMIT }),
});

const save = defineTool({
  name: "save",
  description:
    "Saves a web link to the Library. Returns the new Document ID. If the link is already in the Library, returns the old Document ID and duplicate: true.",
  inputSchema: {
    link: z.string().describe("A web link that starts with http or https."),
    note: z.string().max(MAX_NOTE_LENGTH).optional().describe("A short note about the link."),
  },
  run: async ({ link, note }, { ctx, userId }) =>
    await ctx.runMutation(internal.documents.saveForUser, {
      userId,
      url: link,
      note,
    }),
});

const getDocument = defineTool({
  name: "get_document",
  description:
    "Gets a Document of the Library. A short Document returns its full text. A long Document returns its list of Sections: use get_section to read one.",
  inputSchema: { id: z.string().describe("The Document ID.") },
  run: async ({ id }, { ctx, userId }) => {
    const document = await ctx.runQuery(internal.documents.getForUser, {
      userId,
      id,
    });
    if (!document) throw new Error(ErrorMessage.DocumentNotFound);
    const { textFileId, sections, ...info } = document;
    if (info.status !== DocumentStatus.Ready || !textFileId) return info;

    const blob = await ctx.storage.get(textFileId);
    if (blob && blob.size <= LIBRARY_MCP_CONFIG.maxFullTextBytes) {
      return { ...info, text: await blob.text() };
    }
    return { ...info, sections };
  },
});

const getSection = defineTool({
  name: "get_section",
  description: "Gets the text of one Section of a Document.",
  inputSchema: { id: z.string().describe("The Section ID.") },
  run: async ({ id }, { ctx, userId }) => {
    const section = await ctx.runQuery(internal.documents.getSectionForUser, {
      userId,
      id,
    });
    if (!section) throw new Error(ErrorMessage.SectionNotFound);
    const { textFileId, ...info } = section;
    const text = await readSectionText(ctx, textFileId, section.order);
    if (text === null) throw new Error(ErrorMessage.SectionNotFound);
    return {
      ...info,
      text: text.slice(0, LIBRARY_MCP_CONFIG.maxSectionChars),
      truncated: text.length > LIBRARY_MCP_CONFIG.maxSectionChars,
    };
  },
});

async function readSectionText(
  ctx: ActionCtx,
  textFileId: Parameters<ActionCtx["storage"]["get"]>[0],
  order: number,
): Promise<string | null> {
  const blob = await ctx.storage.get(textFileId);
  if (!blob) return null;
  return splitSections(await blob.text())[order]?.body ?? null;
}

export const libraryTools: McpTool[] = [search, listTags, getInterestProfile, save, getDocument, getSection];
