import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isoNow, nowMs, toDate, utcDayStart } from "./time";

describe("time", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 10, 15, 30));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads the clock", () => {
    expect(nowMs()).toBe(Date.UTC(2026, 11, 10, 15, 30));
    expect(isoNow()).toBe("2026-12-10T15:30:00.000Z");
  });

  it("converts milliseconds to a Date", () => {
    expect(toDate(0).getTime()).toBe(0);
  });

  it("finds the start of the UTC day", () => {
    expect(utcDayStart(nowMs())).toBe(Date.UTC(2026, 11, 10));
  });
});
