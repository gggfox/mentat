const CLOZE_PATTERN = /\{\{c([1-9]\d?)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g;

export const MAX_CLOZE_CARDS = 20;

export function clozeIndexes(text: string): number[] {
  const indexes = new Set<number>();
  for (const match of text.matchAll(CLOZE_PATTERN)) indexes.add(Number(match[1]));
  return [...indexes].sort((a, b) => a - b);
}

export function renderClozeQuestion(text: string, active: number): string {
  return text.replace(CLOZE_PATTERN, (_match, index: string, hidden: string, hint: string | undefined) =>
    Number(index) === active ? `**[${hint ?? "..."}]**` : hidden,
  );
}

export function renderClozeAnswer(text: string, active: number): string {
  return text.replace(CLOZE_PATTERN, (_match, index: string, hidden: string) =>
    Number(index) === active ? `**${hidden}**` : hidden,
  );
}
