import { z } from "zod";
import { internal } from "../_generated/api";
import type { ActionCtx } from "../_generated/server";
import { DEFAULT_SEARCH_LIMIT, MAX_SEARCH_LIMIT, searchLibrary } from "../chunks";
import { ErrorMessage } from "../lib";
import type { Id } from "../_generated/dataModel";
import { defineTool, McpContent, type McpTool } from "../mcpTool";
import { enrich } from "../wideEvent";
import { readSpan, type TextSpan } from "./epub/bookText";
import { EPUB_LIMITS } from "./epub/limits";
import { toBase64 } from "./picture";
import { textPage } from "./sectionPath";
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
    "Searches the Library of the user by exact words and by meaning. Returns Chunks, the best match first, each with its Document title, Section ID, heading and location, link, score, and matchedBy (words, meaning or both). To find a term, send only the term.",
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
    "Saves a web link to the Library: the app reads the page and indexes its text. To keep only a light link, use add_bookmark. Returns the new Document ID. If the link is already in the Library, returns the old Document ID and duplicate: true.",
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
    "Gets a Document of the Library. A short Document returns its full text. A long Document returns its list of Sections, and a book returns its chapters: use list_sections to see more and get_section to read one.",
  inputSchema: { id: z.string().describe("The Document ID.") },
  run: async ({ id }, { ctx, userId }) => {
    const document = await ctx.runQuery(internal.documents.getForUser, {
      userId,
      id,
    });
    if (!document) throw new Error(ErrorMessage.DocumentNotFound);
    const { textFileId, sections, book, ...info } = document;
    if (info.status !== DocumentStatus.Ready || !textFileId) return info;
    if (book) return { ...info, ...book };

    const blob = await ctx.storage.get(textFileId);
    if (blob && blob.size <= LIBRARY_MCP_CONFIG.maxFullTextBytes) {
      return { ...info, text: await blob.text() };
    }
    return { ...info, sections };
  },
});

const listSections = defineTool({
  name: "list_sections",
  description:
    "Lists the Sections of a Document: the chapters of a book, or with parentId the Sections inside one Section. Use it first, then get_section.",
  inputSchema: {
    documentId: z.string().describe("The Document ID."),
    parentId: z.string().optional().describe("A Section ID. Returns only the Sections directly inside it."),
    afterOrder: z.number().int().min(0).optional().describe("The order of the last row, to get the rows after it."),
  },
  run: async ({ documentId, parentId, afterOrder }, { ctx, userId }) => {
    const sections = await ctx.runQuery(internal.sections.listForUser, {
      userId,
      documentId,
      ...(parentId === undefined ? {} : { parentId }),
      ...(afterOrder === undefined ? {} : { afterOrder }),
    });
    if (!sections) throw new Error(parentId ? ErrorMessage.SectionNotFound : ErrorMessage.DocumentNotFound);
    return sections;
  },
});

const getSection = defineTool({
  name: "get_section",
  description:
    "Gets the text of one Section of a Document, its path, the Section before and after it, and its Figures with captions. A mark such as [[Figure 3: caption]] shows the place of a Figure. The text of the Sections inside it is not included: use nextId or list_sections. Use get_figure only when the text and the caption are not sufficient.",
  inputSchema: {
    id: z.string().describe("The Section ID."),
    offset: z.number().int().min(0).optional().describe("The nextOffset of the last call, to read a long Section."),
  },
  run: async ({ id, offset }, { ctx, userId }) => {
    const section = await ctx.runQuery(internal.sections.getForUser, { userId, id });
    const text = section && (await readSectionText(ctx, section));
    if (!section || text === null) throw new Error(ErrorMessage.SectionNotFound);
    const page = textPage(text, offset ?? 0, LIBRARY_MCP_CONFIG.maxSectionChars);
    return { ...section.info, charCount: text.length, ...page, truncated: page.nextOffset !== null };
  },
});

async function readSectionText(
  ctx: ActionCtx,
  section: { info: { order: number }; textFileId: Id<"_storage">; span: TextSpan | null },
): Promise<string | null> {
  const blob = await ctx.storage.get(section.textFileId);
  if (!blob) return null;
  const text = await blob.text();
  if (section.span) return readSpan(text, section.span);
  return splitSections(text)[section.info.order]?.body ?? null;
}

const getFigure = defineTool({
  name: "get_figure",
  description:
    "Gets the picture of one Figure of a book. Read the caption in get_section first, and open the picture only when it is necessary.",
  inputSchema: { id: z.string().describe("The Figure ID from get_section.") },
  run: async ({ id }, { ctx, userId }) => {
    const figure = await ctx.runQuery(internal.sections.getFigureForUser, { userId, id });
    const blob = figure && (await ctx.storage.get(figure.fileId));
    if (!figure || !blob) throw new Error(ErrorMessage.FigureNotFound);
    if (blob.size > EPUB_LIMITS.maxPictureBytes) throw new Error(ErrorMessage.PictureTooLarge);
    enrich({ figure: { id, size: blob.size } });
    return new McpContent([
      { type: "text", text: JSON.stringify(figure.info) },
      { type: "image", data: toBase64(new Uint8Array(await blob.arrayBuffer())), mimeType: figure.mimeType },
    ]);
  },
});

export const libraryTools: McpTool[] = [
  search,
  listTags,
  getInterestProfile,
  save,
  getDocument,
  listSections,
  getSection,
  getFigure,
];
