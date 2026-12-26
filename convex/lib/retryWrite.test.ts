import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { retryWrite, WRITE_RETRY_DELAYS_MS } from "./retryWrite";

const RATE_ERROR = new Error(
  "Too many writes per second. Your deployment is limited to 4 MiB bytes written per second.",
);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

it("writes again after the write limit of one second", async () => {
  const write = vi.fn().mockRejectedValueOnce(RATE_ERROR).mockResolvedValue("saved");
  const result = retryWrite(write);
  await vi.runAllTimersAsync();
  expect(await result).toBe("saved");
  expect(write).toHaveBeenCalledTimes(2);
});

it("stops after the last delay", async () => {
  const write = vi.fn().mockRejectedValue(RATE_ERROR);
  const result = expect(retryWrite(write)).rejects.toThrow("Too many writes");
  await vi.runAllTimersAsync();
  await result;
  expect(write).toHaveBeenCalledTimes(WRITE_RETRY_DELAYS_MS.length + 1);
});

it("does not repeat a write that fails for another cause", async () => {
  const write = vi.fn().mockRejectedValue(new Error("Forbidden"));
  await expect(retryWrite(write)).rejects.toThrow("Forbidden");
  expect(write).toHaveBeenCalledTimes(1);
});
