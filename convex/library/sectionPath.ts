export const MAX_LOCATION_LENGTH = 200;

const SEPARATOR = " > ";
const ELLIPSIS = "…";

export function sectionLocation(titles: readonly string[]): string {
  const known = titles.map((title) => title.trim()).filter(Boolean);
  const full = known.join(SEPARATOR);
  if (full.length <= MAX_LOCATION_LENGTH) return full;
  const room = Math.floor((MAX_LOCATION_LENGTH - SEPARATOR.length * (known.length - 1)) / known.length);
  return known.map((title) => shorten(title, room)).join(SEPARATOR);
}

function shorten(title: string, maxLength: number): string {
  if (title.length <= maxLength) return title;
  return wholeCharacters(title.slice(0, maxLength - ELLIPSIS.length)).trimEnd() + ELLIPSIS;
}

export function wholeCharacters(text: string): string {
  const last = text.charCodeAt(text.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? text.slice(0, -1) : text;
}

export function textPage(text: string, offset: number, maxChars: number): { text: string; nextOffset: number | null } {
  const rest = text.slice(offset);
  if (rest.length <= maxChars) return { text: rest, nextOffset: null };
  const page = wholeCharacters(rest.slice(0, maxChars));
  return { text: page, nextOffset: offset + page.length };
}
