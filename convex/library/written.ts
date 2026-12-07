/** The maximum length of the Markdown of one written Document. */
export const MAX_WRITTEN_LENGTH = 100_000;
export const MAX_WRITTEN_TITLE_LENGTH = 300;

export const WrittenError = {
  EmptyTitle: "Enter a title",
  EmptyBody: "The note is empty",
  TooLong: `The note has more than ${MAX_WRITTEN_LENGTH} characters`,
  NotWritten: "Only a written Document can change its text",
} as const;

const IMAGE_LINK = /!\[([^\]]*)\]\(mentat-file:[^\s)]+(?:\s+"([^"]*)")?\)/g;

/**
 * Makes the text that the indexing reads from the Markdown of a written Document.
 * An image link becomes its alt text, because the file link has no meaning for search.
 */
export function writtenIndexText(body: string): string {
  return body.replace(IMAGE_LINK, (_match, alt: string, title?: string) => {
    const label = title === "excalidraw" ? "Diagram" : "Image";
    return alt.trim() ? `${label}: ${alt.trim()}` : "";
  }).trim();
}

export function parseWrittenFields(input: { title: string; body: string }) {
  const title = input.title.trim().slice(0, MAX_WRITTEN_TITLE_LENGTH);
  const body = input.body.trim();
  if (!title) throw new Error(WrittenError.EmptyTitle);
  if (!body) throw new Error(WrittenError.EmptyBody);
  if (body.length > MAX_WRITTEN_LENGTH) throw new Error(WrittenError.TooLong);
  return { title, body };
}
