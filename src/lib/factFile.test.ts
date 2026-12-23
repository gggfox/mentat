import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FactType } from "../../convex/review/fact";
import { MAX_FILE_FACTS, type FileFact } from "../../convex/review/factFile";
import { SourceKind } from "../../convex/review/source";
import {
  exportFileName,
  FactFileMessage,
  inBatches,
  parseFactFile,
  serializeFactFile,
  summarizeImport,
} from "./factFile";

const STUDY_FIXTURE = readFileSync(new URL("./__fixtures__/backend-fundamentals.yaml", import.meta.url), "utf8");

const basic = `
facts:
  - id: fsrs
    type: basic
    tags: [learning]
    question: What is FSRS?
    answer: A scheduler
`;

function parsed(text: string) {
  const result = parseFactFile(text);
  if (!result.ok) throw new Error(result.error);
  return result;
}

function manyFacts(count: number): string {
  const lines = ["facts:"];
  for (let i = 0; i < count; i += 1) {
    lines.push(`  - {id: f${i}, type: basic, tags: [t], question: q${i}, answer: a${i}}`);
  }
  return lines.join("\n");
}

describe("parseFactFile parse errors", () => {
  it("refuses YAML with a syntax error", () => {
    const result = parseFactFile("facts:\n  - id: [unclosed");
    expect(result.ok).toBe(false);
  });

  it("refuses a file that is not a map with a list", () => {
    expect(parseFactFile("just text")).toEqual({ ok: false, error: FactFileMessage.NotAFile });
    expect(parseFactFile("deck: x")).toEqual({ ok: false, error: FactFileMessage.NotAFile });
    expect(parseFactFile("")).toEqual({ ok: false, error: FactFileMessage.NotAFile });
  });

  it("refuses a file with both lists", () => {
    expect(parseFactFile("facts: []\ncards: []")).toEqual({ ok: false, error: FactFileMessage.BothLists });
  });

  it("marks a bad Fact invalid and keeps the good ones", () => {
    const result = parsed(`${basic}
  - id: no-answer
    type: basic
    tags: [x]
    question: Q
  - id: bad type
    type: nope
    tags: [x]
    question: Q
    answer: A
  - id: extra-key
    type: basic
    tags: [x]
    question: Q
    answer: A
    colour: red
`);
    expect(result.facts.map((fact) => fact.id)).toEqual(["fsrs"]);
    expect(result.invalid.map((item) => item.position)).toEqual([2, 3, 4]);
    expect(result.invalid[0]?.message).toBe(FactFileMessage.AnswerNotText);
  });

  it("marks a multiple choice answer outside the choices invalid", () => {
    const result = parsed(`
facts:
  - {id: mc, type: multiple_choice, tags: [x], question: Q, choices: [a, b], answer: 5}
  - {id: mc2, type: multiple_choice, tags: [x], question: Q, choices: [a, b], answer: b}
`);
    expect(result.facts).toEqual([]);
    expect(result.invalid).toHaveLength(2);
  });

  it("marks an empty tag list, a missing id and a duplicate id invalid", () => {
    const result = parsed(`
facts:
  - {id: a, type: basic, tags: [], question: Q, answer: A}
  - {type: basic, tags: [x], question: Q, answer: A}
  - {id: dup, type: basic, tags: [x], question: Q, answer: A}
  - {id: dup, type: basic, tags: [x], question: Q2, answer: A}
`);
    expect(result.facts.map((fact) => fact.id)).toEqual(["dup"]);
    expect(result.invalid.map((item) => item.message)).toContain(FactFileMessage.DuplicateId);
    expect(result.invalid).toHaveLength(3);
  });
});

describe("the 500 Fact limit", () => {
  it("accepts a file with 500 Facts", () => {
    expect(parsed(manyFacts(MAX_FILE_FACTS)).facts).toHaveLength(MAX_FILE_FACTS);
  });

  it("refuses a file with 501 Facts", () => {
    expect(parseFactFile(manyFacts(MAX_FILE_FACTS + 1))).toEqual({ ok: false, error: FactFileMessage.TooManyFacts });
  });
});

describe("the Study draft file", () => {
  it("reads all 10 cards", () => {
    const result = parsed(STUDY_FIXTURE);
    expect(result.invalid).toEqual([]);
    expect(result.facts).toHaveLength(10);
    const first = result.facts[0];
    expect(first?.type).toBe(FactType.MultipleChoice);
    expect(first?.answerIndex).toBe(3);
    expect(first?.choices).toHaveLength(4);
    expect(first?.back).toBeUndefined();
  });
});

describe("serializeFactFile", () => {
  const facts: FileFact[] = [
    { id: "b1", type: FactType.Basic, tags: ["a", "b"], front: "Line one\nLine two", back: "Back: with colon" },
    { id: "b2", type: FactType.BasicReverse, tags: ["a"], front: "Front", back: "123" },
    {
      id: "s1",
      type: FactType.Basic,
      tags: ["a"],
      front: "With a Source",
      back: "Back",
      source: { kind: SourceKind.Book, title: "AI Engineering", location: "Ch. 6 Agents > Planning" },
    },
    {
      id: "m1",
      type: FactType.MultipleChoice,
      tags: ["c"],
      front: "Pick",
      choices: ["x", "yes", "null"],
      answerIndex: 2,
      explanation: "Because",
    },
  ];

  it("writes the file keys", () => {
    const text = serializeFactFile(facts);
    expect(text).toContain("type: basic_reverse");
    expect(text).toContain("type: multiple_choice");
    expect(text).toContain("question:");
  });

  it("reads back what it wrote", () => {
    const result = parsed(serializeFactFile(facts));
    expect(result.invalid).toEqual([]);
    expect(result.facts).toEqual(facts);
  });
});

describe("import helpers", () => {
  it("counts the statuses", () => {
    const statuses = [{ status: "new" }, { status: "new" }, { status: "changed" }, { status: "unchanged" }] as const;
    expect(summarizeImport(statuses, 3)).toEqual({ created: 2, changed: 1, unchanged: 1, invalid: 3 });
  });

  it("splits a list in batches", () => {
    expect(inBatches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(inBatches([], 2)).toEqual([]);
  });

  it("names the export file from the Tag", () => {
    expect(exportFileName(undefined)).toBe("mentat-facts.yaml");
    expect(exportFileName("Web / SQL!")).toBe("mentat-facts-web-sql.yaml");
  });
});

describe("Cloze entries", () => {
  const text = "facts:\n  - id: c1\n    type: cloze\n    tags: [ml]\n    question: A {{c1::b}} c\n";

  it("accepts a Cloze entry with no answer", () => {
    const result = parseFactFile(text);
    expect(result).toMatchObject({ ok: true, invalid: [], facts: [{ type: "cloze", back: "" }] });
  });

  it("refuses a Cloze entry with no hidden part", () => {
    const result = parseFactFile(text.replace("{{c1::b}}", "b"));
    expect(result).toMatchObject({ ok: true, facts: [], invalid: [{ id: "c1" }] });
  });
});
