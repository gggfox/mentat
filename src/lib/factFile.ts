import { parseDocument, stringify } from "yaml";
import { z } from "zod";
import { FactType, parseFactFields } from "../../convex/review/fact";
import { toSource } from "../../convex/review/source";
import {
  FACT_ID_PATTERN,
  ImportStatus,
  MAX_FILE_FACTS,
  MAX_ID_LENGTH,
  type FileFact,
  type FileSchedule,
} from "../../convex/review/factFile";

export const MAX_FILE_CHARS = 5_000_000;

export const FactFileMessage = {
  TooLarge: `The file is larger than ${MAX_FILE_CHARS} characters`,
  NotAFile: "The file must hold a list of Facts under the key `facts`",
  BothLists: "The file has both `facts` and `cards`. Use one key",
  TooManyFacts: `The file has more than ${MAX_FILE_FACTS} Facts`,
  BadId: `The id must have 1 to ${MAX_ID_LENGTH} letters, digits, or . _ : -`,
  DuplicateId: "Another Fact in the file has the same id",
  AnswerNotText: "The answer must be text. Put it in quotes",
  AnswerNotIndex: "The answer of a multiple choice Fact must be the 0-based index of a choice",
} as const;

const FILE_TYPE = {
  [FactType.Basic]: "basic",
  [FactType.BasicReverse]: "basic_reverse",
  [FactType.MultipleChoice]: "multiple_choice",
  [FactType.Cloze]: "cloze",
} as const;

const TYPE_BY_FILE_TYPE = {
  basic: FactType.Basic,
  basic_reverse: FactType.BasicReverse,
  multiple_choice: FactType.MultipleChoice,
  cloze: FactType.Cloze,
} as const;

const scheduleSchema = z.strictObject({
  state: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  scheduleStatus: z.enum(["new", "learning", "review"]),
  dueAt: z.number(),
  lastReviewAt: z.number().nullable(),
  stability: z.number(),
  stabilityFast: z.number(),
  difficulty: z.number(),
  reps: z.number(),
  lapses: z.number(),
  scheduledDays: z.number(),
  learningStep: z.number(),
});

const entrySchema = z.strictObject({
  id: z.string(),
  type: z.enum(["basic", "basic_reverse", "multiple_choice", "cloze"]),
  tags: z.array(z.string()),
  question: z.string(),
  answer: z.union([z.string(), z.number()]).optional(),
  choices: z.array(z.string()).optional(),
  explanation: z.string().optional(),
  source: z
    .strictObject({
      kind: z.enum(["book", "website", "youtube", "other"]),
      title: z.string(),
      url: z.string().optional(),
      location: z.string().optional(),
    })
    .optional(),
  schedule: z
    .strictObject({ frontToBack: scheduleSchema.optional(), backToFront: scheduleSchema.optional() })
    .optional(),
});

type Entry = z.infer<typeof entrySchema>;

const fileSchema = z.looseObject({
  facts: z.array(z.unknown()).optional(),
  cards: z.array(z.unknown()).optional(),
});

export type InvalidFact = { position: number; id?: string; message: string };

export type ParsedFactFile = { ok: false; error: string } | { ok: true; facts: FileFact[]; invalid: InvalidFact[] };

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => (issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message))
    .join("; ");
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function checkAnswer(entry: Entry): string | null {
  if (entry.type === "multiple_choice") {
    return typeof entry.answer === "number" && Number.isInteger(entry.answer) ? null : FactFileMessage.AnswerNotIndex;
  }
  if (entry.type === "cloze" && entry.answer === undefined) return null;
  return typeof entry.answer === "string" ? null : FactFileMessage.AnswerNotText;
}

function toFileSchedule(schedule: NonNullable<Entry["schedule"]>): FileSchedule {
  return {
    ...(schedule.frontToBack === undefined ? {} : { frontToBack: schedule.frontToBack }),
    ...(schedule.backToFront === undefined ? {} : { backToFront: schedule.backToFront }),
  };
}

function toFileFact(entry: Entry): FileFact {
  const type = TYPE_BY_FILE_TYPE[entry.type];
  const multipleChoice = type === FactType.MultipleChoice;
  const parsed = parseFactFields({
    type,
    front: entry.question,
    tags: entry.tags,
    ...(multipleChoice
      ? { choices: entry.choices, answerIndex: Number(entry.answer) }
      : { back: entry.answer === undefined ? "" : String(entry.answer) }),
    ...(entry.explanation === undefined ? {} : { explanation: entry.explanation }),
    ...(entry.source === undefined ? {} : { source: toSource(entry.source) }),
  });
  return {
    id: entry.id.trim(),
    type,
    tags: parsed.tags,
    front: parsed.front,
    ...(multipleChoice ? {} : { back: parsed.back }),
    ...(parsed.choices === undefined ? {} : { choices: parsed.choices }),
    ...(parsed.answerIndex === undefined ? {} : { answerIndex: parsed.answerIndex }),
    ...(parsed.explanation === undefined ? {} : { explanation: parsed.explanation }),
    ...(parsed.source === undefined ? {} : { source: parsed.source }),
    ...(entry.schedule === undefined ? {} : { schedule: toFileSchedule(entry.schedule) }),
  };
}

function idOf(raw: unknown): string | undefined {
  if (typeof raw !== "object" || raw === null || !("id" in raw)) return undefined;
  return typeof raw.id === "string" ? raw.id : undefined;
}

function parseEntry(raw: unknown, seen: Set<string>): FileFact | string {
  const checked = entrySchema.safeParse(raw);
  if (!checked.success) return describeIssues(checked.error);
  const entry = checked.data;
  const id = entry.id.trim();
  if (id.length > MAX_ID_LENGTH || !FACT_ID_PATTERN.test(id)) return FactFileMessage.BadId;
  if (seen.has(id)) return FactFileMessage.DuplicateId;
  const answerProblem = checkAnswer(entry);
  if (answerProblem) return answerProblem;
  try {
    const fact = toFileFact(entry);
    seen.add(id);
    return fact;
  } catch (error) {
    return errorText(error);
  }
}

function readLists(value: unknown): { error: string } | { list: unknown[] } {
  const file = fileSchema.safeParse(value);
  if (!file.success) return { error: FactFileMessage.NotAFile };
  const { facts, cards } = file.data;
  if (facts && cards) return { error: FactFileMessage.BothLists };
  const list = facts ?? cards;
  if (!list) return { error: FactFileMessage.NotAFile };
  if (list.length > MAX_FILE_FACTS) return { error: FactFileMessage.TooManyFacts };
  return { list };
}

export function parseFactFile(text: string): ParsedFactFile {
  if (text.length > MAX_FILE_CHARS) return { ok: false, error: FactFileMessage.TooLarge };
  const document = parseDocument(text);
  const syntaxError = document.errors[0];
  if (syntaxError) return { ok: false, error: syntaxError.message };
  const lists = readLists(document.toJS());
  if ("error" in lists) return { ok: false, error: lists.error };

  const facts: FileFact[] = [];
  const invalid: InvalidFact[] = [];
  const seen = new Set<string>();
  for (const [index, raw] of lists.list.entries()) {
    const result = parseEntry(raw, seen);
    if (typeof result === "string") {
      const id = idOf(raw);
      invalid.push({ position: index + 1, ...(id === undefined ? {} : { id }), message: result });
    } else {
      facts.push(result);
    }
  }
  return { ok: true, facts, invalid };
}

function toEntry(fact: FileFact) {
  const multipleChoice = fact.type === FactType.MultipleChoice;
  return {
    id: fact.id,
    type: FILE_TYPE[fact.type],
    tags: fact.tags,
    question: fact.front,
    answer: multipleChoice ? fact.answerIndex : fact.back,
    ...(fact.choices === undefined ? {} : { choices: fact.choices }),
    ...(fact.explanation === undefined ? {} : { explanation: fact.explanation }),
    ...(fact.source === undefined ? {} : { source: fact.source }),
    ...(fact.schedule === undefined ? {} : { schedule: fact.schedule }),
  };
}

export function serializeFactFile(facts: readonly FileFact[]): string {
  return stringify({ facts: facts.map(toEntry) }, { lineWidth: 0 });
}

export type ImportSummary = { created: number; changed: number; unchanged: number; invalid: number };

export function summarizeImport(statuses: readonly { status: ImportStatus }[], invalidCount: number): ImportSummary {
  const count = (status: ImportStatus) => statuses.filter((item) => item.status === status).length;
  return {
    created: count(ImportStatus.New),
    changed: count(ImportStatus.Changed),
    unchanged: count(ImportStatus.Unchanged),
    invalid: invalidCount,
  };
}

export function inBatches<T>(items: readonly T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let start = 0; start < items.length; start += size) batches.push(items.slice(start, start + size));
  return batches;
}

export function exportFileName(tag: string | undefined): string {
  const slug = (tag ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug ? `mentat-facts-${slug}.yaml` : "mentat-facts.yaml";
}
