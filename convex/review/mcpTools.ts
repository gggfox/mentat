import { z } from "zod";
import { internal } from "../_generated/api";
import { DEFAULT_SEARCH_FACTS, MAX_SEARCH_FACTS } from "../facts";
import { MAX_DUE_CARDS } from "../cards";
import { defineTool, type McpTool } from "../mcpTool";
import { MAX_TAG_LENGTH, MAX_TAGS } from "../library/tag";
import { FactType, MAX_CHOICES, MAX_FIELD_LENGTH, MIN_CHOICES } from "./fact";
import { nowMs } from "../lib/time";
import {
  MAX_SOURCE_LOCATION_LENGTH,
  MAX_SOURCE_TITLE_LENGTH,
  MAX_SOURCE_URL_LENGTH,
  SourceKind,
  toSource,
} from "./source";
import { Grade } from "./validators";
import { MAX_ANSWER_TRANSCRIPT_LENGTH } from "./voiceGrade";

const SearchError = { NoCriteria: "Give text or a Tag" } as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DUE_LIMIT = 20;

const factTypes = Object.values(FactType) as [FactType, ...FactType[]];

const typeField = z.enum(factTypes).describe("The Fact type. It sets the Cards that the Fact makes.");
const tagsField = z
  .array(z.string().min(1).max(MAX_TAG_LENGTH))
  .min(1)
  .max(MAX_TAGS)
  .describe("Tag names, the most relevant Tag first.");
const choicesField = z
  .array(z.string().max(MAX_FIELD_LENGTH))
  .min(MIN_CHOICES)
  .max(MAX_CHOICES)
  .describe("Multiple choice only: the Choices, in Markdown.");
const answerIndexField = z
  .number()
  .int()
  .min(0)
  .max(MAX_CHOICES - 1)
  .describe("Multiple choice only: the index of the correct Choice, from 0.");
const explanationField = z
  .string()
  .max(MAX_FIELD_LENGTH)
  .describe("Multiple choice only: Markdown that shows after the answer.");

const SOURCE_REQUIRED =
  "create_fact needs a source: an object with kind (book, website, youtube or other), title, and optional url and location. For a Section of a book, give sectionId instead";

const sourceField = z
  .object(
    {
      kind: z.enum(SourceKind).describe("website and youtube need a url."),
      title: z.string().max(MAX_SOURCE_TITLE_LENGTH).describe("The title of the book, page or video."),
      url: z.string().max(MAX_SOURCE_URL_LENGTH).optional().describe("An http or https link."),
      location: z
        .string()
        .max(MAX_SOURCE_LOCATION_LENGTH)
        .optional()
        .describe("The place in the Source, for example a chapter or a timestamp."),
    },
    { error: (issue) => (issue.input === undefined ? SOURCE_REQUIRED : undefined) },
  )
  .describe("Where the Fact comes from.");

const createFact = defineTool({
  name: "create_fact",
  description:
    "Makes a Fact in the review queue of the user. The Fact makes its Cards at once. Returns the Fact ID. A Fact needs a source, or the sectionId of a Section of a book. A Quote needs a Document ID or a Section ID. A Multiple choice Fact needs choices and answerIndex, and no back. A Cloze Fact has hidden parts in the front, like {{c1::answer}} or {{c1::answer::hint}}, and makes one Card for each number.",
  inputSchema: {
    type: typeField,
    front: z.string().max(MAX_FIELD_LENGTH).describe("The Front (the question for Multiple choice), in Markdown."),
    back: z
      .string()
      .max(MAX_FIELD_LENGTH)
      .optional()
      .describe(
        "The Back, in Markdown. Required for Basic and Basic and reverse. For Cloze it is optional extra text.",
      ),
    choices: choicesField.optional(),
    answerIndex: answerIndexField.optional(),
    explanation: explanationField.optional(),
    tags: tagsField,
    documentId: z.string().optional().describe("The ID of the Document that is the source of the Fact."),
    quote: z
      .string()
      .max(MAX_FIELD_LENGTH)
      .optional()
      .describe("A short piece of the text of the Document. It needs documentId or sectionId."),
    source: sourceField.optional(),
    sectionId: z
      .string()
      .optional()
      .describe(
        "A Section of a book in the Library. It sets documentId and the source (the book and the location of the Section), so give no source.",
      ),
  },
  run: async ({ source, sectionId, ...args }, { ctx, userId }) => {
    if (source === undefined && sectionId === undefined) throw new Error(SOURCE_REQUIRED);
    const origin = {
      ...(source === undefined ? {} : { source: toSource(source) }),
      ...(sectionId === undefined ? {} : { sectionId }),
    };
    return { id: await ctx.runMutation(internal.facts.createForUser, { userId, ...args, ...origin }) };
  },
});

const updateFact = defineTool({
  name: "update_fact",
  description:
    "Changes a Fact. A field that you do not give stays as it is. The Cards keep their schedules. A change of the Fact type adds or deletes Cards. Returns the Fact.",
  inputSchema: {
    id: z.string().describe("The Fact ID."),
    type: typeField.optional(),
    front: z.string().max(MAX_FIELD_LENGTH).optional(),
    back: z.string().max(MAX_FIELD_LENGTH).optional(),
    choices: choicesField.optional(),
    answerIndex: answerIndexField.optional(),
    explanation: explanationField.optional(),
    tags: tagsField.optional().describe("Replaces all Tags of the Fact."),
    documentId: z.string().optional(),
    quote: z.string().max(MAX_FIELD_LENGTH).optional(),
    source: sourceField.optional().describe("Replaces the full Source of the Fact."),
  },
  run: async ({ source, ...args }, { ctx, userId }) => {
    const id = await ctx.runMutation(internal.facts.updateForUser, {
      userId,
      ...args,
      ...(source === undefined ? {} : { source: toSource(source) }),
    });
    return await ctx.runQuery(internal.facts.getForUser, { userId, id });
  },
});

const getFact = defineTool({
  name: "get_fact",
  description:
    "Gets one Fact with its Tags, its Source and its archive state. archive is null when the Fact is not in the Archive.",
  inputSchema: { id: z.string().describe("The Fact ID.") },
  run: async ({ id }, { ctx, userId }) => await ctx.runQuery(internal.facts.getForUser, { userId, id }),
});

const searchFacts = defineTool({
  name: "search_facts",
  description: `Finds Facts of the user, with their Tags and Source. It leaves out archived Facts. Give text, tag, or both. text matches the Front or the Back, ignoring case. The search reads at most 2000 Facts.`,
  inputSchema: {
    text: z.string().min(1).optional().describe("Words in the Front or the Back."),
    tag: z.string().min(1).max(MAX_TAG_LENGTH).optional().describe("A Tag name."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_SEARCH_FACTS)
      .optional()
      .describe(`The maximum count of Facts. The default is ${DEFAULT_SEARCH_FACTS}.`),
  },
  run: async ({ text, tag, limit }, { ctx, userId }) => {
    if (!text?.trim() && !tag?.trim()) throw new Error(SearchError.NoCriteria);
    return await ctx.runQuery(internal.facts.searchForUser, {
      userId,
      text,
      tag,
      limit: limit ?? DEFAULT_SEARCH_FACTS,
    });
  },
});

function dayStartNow(): number {
  const now = nowMs();
  return now - (now % DAY_MS);
}

const gradeField = z.enum(Object.values(Grade) as [Grade, ...Grade[]]);

const nextReviewCard = defineTool({
  name: "next_review_card",
  description:
    "Gets the next Due Card for a voice review, or null when no Card is Due. Read the prompt to the user. Do not read the answer before the user answers. Then grade the answer with grade_card.",
  inputSchema: {},
  run: async (_args, { ctx, userId }) => {
    const [card] = await ctx.runQuery(internal.cards.listDueForUser, { userId, dayStart: dayStartNow(), limit: 1 });
    if (!card) return null;
    const { fact, ...rest } = card;
    return {
      ...rest,
      factType: fact?.type ?? null,
      multipleChoice: fact?.choices
        ? { choices: fact.choices, answerIndex: fact.answerIndex, explanation: fact.explanation }
        : null,
    };
  },
});

const gradeCard = defineTool({
  name: "grade_card",
  description:
    "Records the Review of a Card with the same schedule as the app. Give the grade that you suggest from the spoken answer, and the final grade. The final grade can be the same or harder The order from hardest to easiest is again, hard, good, easy. The final grade cannot be easier than the suggested grade. Returns the next Due time.",
  inputSchema: {
    cardId: z.string().describe("The Card ID, from next_review_card."),
    suggestedGrade: gradeField.describe("The grade that you suggest from the answer."),
    finalGrade: gradeField.describe("The grade to record. The user can choose a harder grade than the suggested one."),
    answerTranscript: z
      .string()
      .max(MAX_ANSWER_TRANSCRIPT_LENGTH)
      .optional()
      .describe(`What the user said. ${MAX_ANSWER_TRANSCRIPT_LENGTH} characters at most.`),
  },
  run: async ({ answerTranscript, ...args }, { ctx, userId }) =>
    await ctx.runMutation(internal.cards.gradeForUser, {
      userId,
      ...args,
      ...(answerTranscript === undefined ? {} : { answerTranscript }),
    }),
});

const listDue = defineTool({
  name: "list_due",
  description:
    "Lists the Due Cards of the user with their Facts. Due Cards come before new Cards. A day has a fixed count of new and Due Cards. The day starts at 00:00 UTC.",
  inputSchema: {
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_DUE_CARDS)
      .optional()
      .describe(`The maximum count of Cards. The default is ${DEFAULT_DUE_LIMIT}.`),
  },
  run: async ({ limit }, { ctx, userId }) => {
    return await ctx.runQuery(internal.cards.listDueForUser, {
      userId,
      dayStart: dayStartNow(),
      limit: limit ?? DEFAULT_DUE_LIMIT,
    });
  },
});

export const factTools: McpTool[] = [createFact, updateFact, getFact, searchFacts, listDue, nextReviewCard, gradeCard];
