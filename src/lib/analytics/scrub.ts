export const SCRUB_LIMITS = { stringLength: 500, depth: 8, arrayLength: 100 } as const;

const URL_PATTERN = /\bhttps?:\/\/[^\s"'<>()?#]+(?:[?#]\S*)?/g;
const SECRET_PATTERNS: readonly [RegExp, string][] = [
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, "[token]"],
  [/\bBearer\s+\S+/gi, "Bearer [token]"],
  [/\bmentat_[\w-]+/g, "[token]"],
  [/[\w.%+-]+@[\w-]+(\.[\w-]+)+/g, "[email]"],
  [/\b[0-9a-fA-F]{16,}\b/g, "[redacted]"],
  [/[\w-]{32,}/g, "[redacted]"],
];
const SDK_ID_KEY = /^(token|uuid|distinct_id|\$[a-z_]*_id)$/;
const DROPPED_KEYS = new Set(["$title", "$el_text", "$elements", "$elements_chain", "$set", "$set_once"]);

function withoutQuery(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.origin + parsed.pathname;
  } catch {
    return "[url]";
  }
}

export function scrubText(text: string): string {
  let result = text.replace(URL_PATTERN, withoutQuery);
  for (const [pattern, replacement] of SECRET_PATTERNS) result = result.replace(pattern, replacement);
  return result.slice(0, SCRUB_LIMITS.stringLength);
}

export function scrubValue(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return scrubText(value);
  if (value === null || typeof value !== "object") return value;
  if (depth >= SCRUB_LIMITS.depth) return "[depth]";
  if (Array.isArray(value)) return value.slice(0, SCRUB_LIMITS.arrayLength).map((item) => scrubValue(item, depth + 1));
  return scrubProperties(value, depth + 1);
}

export function scrubProperties(properties: object, depth = 0): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (DROPPED_KEYS.has(key)) continue;
    result[key] = SDK_ID_KEY.test(key) && depth === 0 ? value : scrubValue(value, depth);
  }
  return result;
}
