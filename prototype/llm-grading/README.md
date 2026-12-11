# PROTOTYPE 49: LLM grading of Practice prompts

This folder is throwaway code. It answers issue #49. Do not merge it into the app. It lives on the branch `prototype/49-llm-grading`.

## Question

Should an LLM judge give one pass or fail grade, or pass or fail for each rubric item? How well does it agree with the owner?

## Contents

| File | Use |
| --- | --- |
| `prompts.json` | 8 Practice prompts with a 4-item rubric each. The topics follow the `ai-engineering` folders. |
| `answers.json` | 24 sample answers. Quality is mixed on purpose. The agent wrote them. |
| `labels.draft.json` | Draft labels written by the agent. Not valid for decisions. |
| `labels.json` | Your labels. Create it with the labeling page. The report uses it when it exists. |
| `fixtures/simulated-responses.json` | SIMULATED judge responses. They are not real model output. |
| `fixtures/live-responses.json` | Real recorded responses. The live script creates it. The report prefers it. |
| `.spend.json` | Total live spend. Git ignores it. |

## Commands

1. `pnpm proto:grading` prints the report. It needs no key and costs $0.
2. `pnpm proto:grading:label` writes `label.out.html`. Open it, label the answers, click Download, and save the file as `prototype/llm-grading/labels.json`.
3. `export OPENROUTER_API_KEY=...` then `pnpm proto:grading:live` makes paid calls. It stops at $2 total across all runs. It prints the cost of each call. Use `--limit=N` or `--model=text` to run less.

## Models

| Model | Note |
| --- | --- |
| `openai/gpt-4o-mini` | The fund document extraction default. |
| `typesafe/jev-router` | A router. OpenRouter lists its price as -1 (varies). The script assumes $5 and $25 per million tokens for the cap. It uses the cost that OpenRouter reports. |
| `anthropic/claude-haiku-5.5` | The current Haiku. |
