import { z } from "zod";
import { internal } from "../_generated/api";
import { defineTool, type McpTool } from "../mcpTool";
import { AttemptKind, RecordKind, STUDY_LIMITS } from "./rules";

const sessionId = z.string().describe("The Study session ID, from start_study_session or get_study_history.");
const recordId = z.string().describe("The learning record ID, from finish_study_session or get_study_history.");
const shortText = z.string().trim().min(1).max(STUDY_LIMITS.textLength);
const attemptText = z.string().max(STUDY_LIMITS.attemptTextLength);
const recordKind = z
  .enum(RecordKind)
  .describe(
    "understood: an explain-back with score 3 or 4. priorKnowledge: what the user knew before. misconception: a wrong idea. goalChange: a new goal.",
  );

const startStudySession = defineTool({
  name: "start_study_session",
  description: `Starts a Study session of 1 to ${STUDY_LIMITS.sectionsPerSession} Sections of a book. Call get_study_history first. The user has one open session: a new session stops the open one, and stoppedSessionId gives its ID.`,
  inputSchema: {
    documentId: z.string().describe("The Document ID of an EPUB or a PDF."),
    sectionIds: z
      .array(z.string())
      .min(1)
      .max(STUDY_LIMITS.sectionsPerSession)
      .describe("The Section IDs from list_sections, in reading order."),
    goal: shortText.optional().describe("What the user wants to learn, in the words of the user."),
  },
  run: async ({ goal, ...args }, { ctx, userId, caller }) =>
    await ctx.runMutation(internal.study.sessions.startForUser, {
      userId,
      ...args,
      ...(goal === undefined ? {} : { goal }),
      by: caller,
    }),
});

const recordAttempt = defineTool({
  name: "record_attempt",
  description: `Records one question or one explain-back of the open Study session, with the answer of the user and your score. Score strictly: 0 no answer or wrong, 1 some correct words, 2 the main idea with big gaps, 3 correct with small gaps, 4 correct and complete with the "why". A session has at most ${STUDY_LIMITS.attemptsPerSession} Attempts.`,
  inputSchema: {
    sessionId,
    sectionId: z.string().describe("A Section of the session."),
    kind: z
      .enum(AttemptKind)
      .describe(
        "pretest: before the reading. explainBack: the user explains a Section. why: a follow-up question. quiz: other practice, and each retry of a posttest question. posttest: after the reading.",
      ),
    prompt: attemptText.min(1).describe("Your question. Do not copy the text of the Section."),
    answer: attemptText.describe("What the user said, in the words of the user. Empty when there is no answer."),
    score: z.number().int().min(0).max(STUDY_LIMITS.maxScore),
    gaps: z
      .array(z.string().trim().min(1).max(STUDY_LIMITS.gapLength))
      .max(STUDY_LIMITS.gaps)
      .default([])
      .describe("What was wrong or missing in the answer, in short texts."),
  },
  run: async (args, { ctx, userId }) =>
    await ctx.runMutation(internal.study.sessions.recordAttemptForUser, { userId, ...args }),
});

const showFigure = defineTool({
  name: "show_figure",
  description:
    "Shows one Figure of the open Study session on the Study screen of the user. Without figureId, the screen shows no Figure. It does not send the picture to you: use get_figure for that.",
  inputSchema: {
    sessionId,
    figureId: z.string().optional().describe("A Figure ID from get_section, of a Section of the session."),
  },
  run: async ({ figureId, ...args }, { ctx, userId }) =>
    await ctx.runMutation(internal.study.sessions.showFigureForUser, {
      userId,
      ...args,
      ...(figureId === undefined ? {} : { figureId }),
    }),
});

const newRecord = z
  .object({
    kind: recordKind,
    text: shortText.describe("One thing that the session showed about the user."),
    evidence: shortText.optional().describe("What the user said or did that shows it."),
    sectionId: z.string().optional().describe("The Section of the session that it is about."),
    supersedes: z.string().optional().describe("The ID of an old learning record that this record replaces."),
  })
  .transform(({ kind, text, evidence, sectionId, supersedes }) => ({
    kind,
    text,
    ...(evidence === undefined ? {} : { evidence }),
    ...(sectionId === undefined ? {} : { sectionId }),
    ...(supersedes === undefined ? {} : { supersedes }),
  }));

const finishStudySession = defineTool({
  name: "finish_study_session",
  description:
    "Closes the open Study session and saves its learning records. Returns the pretest and the posttest score of each Section, and the saved records. Then tell the user each saved record, and correct a wrong one with update_learning_record or delete_learning_record.",
  inputSchema: {
    sessionId,
    summary: shortText.describe("What the user studied and how it went."),
    nextStep: shortText.optional().describe("What to do first in the next session."),
    records: z
      .array(newRecord)
      .max(STUDY_LIMITS.recordsPerFinish)
      .default([])
      .describe(`Learning records that have evidence. ${STUDY_LIMITS.recordsPerFinish} at most.`),
  },
  run: async ({ nextStep, ...args }, { ctx, userId }) =>
    await ctx.runMutation(internal.study.sessions.finishForUser, {
      userId,
      ...args,
      ...(nextStep === undefined ? {} : { nextStep }),
    }),
});

const getStudyHistory = defineTool({
  name: "get_study_history",
  description:
    "Gets what the user studied: the last nextStep, the last scores of each Section (weak Sections first), the active learning records, the last sessions, and the questions of the last session. An open session has the state open: continue it with its ID. It returns no Section text.",
  inputSchema: {
    documentId: z.string().optional().describe("Only the history of this book."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(STUDY_LIMITS.historySessions)
      .default(STUDY_LIMITS.defaultHistorySessions)
      .describe(`The maximum count of sessions. The default is ${STUDY_LIMITS.defaultHistorySessions}.`),
  },
  run: async ({ documentId, limit }, { ctx, userId }) =>
    await ctx.runQuery(internal.study.history.historyForUser, {
      userId,
      limit,
      ...(documentId === undefined ? {} : { documentId }),
    }),
});

const updateLearningRecord = defineTool({
  name: "update_learning_record",
  description:
    "Changes a learning record that the user corrects. A field that you do not give stays as it is. Returns the record.",
  inputSchema: {
    id: recordId,
    text: shortText.optional(),
    evidence: z.string().max(STUDY_LIMITS.textLength).optional().describe("An empty text removes the evidence."),
    kind: recordKind.optional(),
  },
  run: async ({ id, text, evidence, kind }, { ctx, userId }) =>
    await ctx.runMutation(internal.study.records.updateForUser, {
      userId,
      id,
      ...(text === undefined ? {} : { text }),
      ...(evidence === undefined ? {} : { evidence }),
      ...(kind === undefined ? {} : { kind }),
    }),
});

const deleteLearningRecord = defineTool({
  name: "delete_learning_record",
  description:
    "Deletes a learning record forever. Use it only when the user says that the record is wrong. A record that it replaced becomes active again.",
  inputSchema: { id: recordId },
  run: async ({ id }, { ctx, userId }) => await ctx.runMutation(internal.study.records.removeForUser, { userId, id }),
});

export const studyTools: McpTool[] = [
  getStudyHistory,
  startStudySession,
  recordAttempt,
  showFigure,
  finishStudySession,
  updateLearningRecord,
  deleteLearningRecord,
];
