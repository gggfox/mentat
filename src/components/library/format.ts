/** The host name of a link, without "www.". */
export function siteName(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return link;
  }
}

/** A short date. It shows the year only for an earlier year. */
export function formatDate(timestamp: number): string {
  const date = new Date(timestamp);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** Convex adds a prefix to server errors. This keeps only the message. */
export function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const match = /Uncaught Error: (.*?)(\n|$)/.exec(text);
  return match?.[1] ?? text;
}

export function formatTimestamp(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}
