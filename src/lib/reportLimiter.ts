const WINDOW_MS = 60_000;
const MAX_REPORTS_PER_WINDOW = 20;
const MAX_REPORTS_PER_CALLER = 5;
const MAX_CALLERS = 500;
const OVERFLOW_CALLER = "overflow";

export function callerKey(forwardedFor: string | undefined): string {
  const last = forwardedFor?.split(",").at(-1)?.trim();
  return last ? last.slice(0, 64) : "unknown";
}

export function createReportLimiter() {
  let startedAt = 0;
  let total = 0;
  let callers = new Map<string, number>();

  return function allow(now: number, caller: string): boolean {
    if (now - startedAt >= WINDOW_MS) {
      startedAt = now;
      total = 0;
      callers = new Map();
    }
    const key = callers.has(caller) || callers.size < MAX_CALLERS ? caller : OVERFLOW_CALLER;
    const count = (callers.get(key) ?? 0) + 1;
    callers.set(key, count);
    if (count > MAX_REPORTS_PER_CALLER || total >= MAX_REPORTS_PER_WINDOW) return false;
    total += 1;
    return true;
  };
}
