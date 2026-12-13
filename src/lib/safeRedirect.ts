const BASE = "http://mentat.invalid";

export function safeRedirectPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/";
  }
  const url = new URL(value, BASE);
  if (url.origin !== BASE) return "/";
  return url.pathname + url.search;
}

export function consentPath(requestId: string): string {
  return `/oauth/consent?${new URLSearchParams({ request: requestId }).toString()}`;
}
