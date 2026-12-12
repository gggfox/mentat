# Facts file

A Facts file is a YAML file. Use it to import and export Facts on the Review tab.

## Format

The file has a list under `facts`. The key `cards` also works, for the draft Study files. Other top-level keys are ignored.

Each Fact has these keys. Other keys make the Fact invalid.

| Key | Use |
| --- | --- |
| `id` | Stable name of the Fact. Letters, digits, `.` `_` `:` `-`. Up to 100 characters. |
| `type` | `basic`, `basic_reverse`, `multiple_choice` or `cloze`. |
| `tags` | 1 to 5 Tags. |
| `question` | The Front. |
| `answer` | The Back as text (for `cloze`, optional extra text, can be empty), or for `multiple_choice` the 0-based index of the correct choice. |
| `choices` | `multiple_choice` only. 2 to 6 choices. |
| `explanation` | `multiple_choice` only. Optional. |
| `schedule` | Optional. The FSRS schedule of `frontToBack` and `backToFront`. A `cloze` Fact ignores it. |

```yaml
facts:
  - id: fsrs-basic
    type: basic
    tags: [learning]
    question: What is FSRS?
    answer: A spaced repetition scheduler
  - id: capital-reverse
    type: basic_reverse
    tags: [geography]
    question: France
    answer: Paris
  - id: index-choice
    type: multiple_choice
    tags: [sql, indexes]
    question: Which index serves WHERE a = 1 ORDER BY b?
    choices: [Index on b, Index on a, Index on (a, b), No index]
    answer: 2
    explanation: Equality column first, sort column last.
```

## Rules

1. A file has at most 500 Facts.
2. A second import with the same `id` updates the Fact. It does not make a copy. The Cards keep their schedules, unless the file has a `schedule`.
3. An export uses the Convex id as `id` for a Fact that came from the app.
4. Import shows the count of new, changed, unchanged and invalid Facts before it writes.
5. Quote an `answer` that looks like a number or a boolean, for example `answer: "42"`.
