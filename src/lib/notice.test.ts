import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearNotice,
  getNotice,
  mutationFailed,
  subscribeNotice,
} from "./notice";

afterEach(() => {
  clearNotice();
  vi.restoreAllMocks();
});

describe("mutationFailed", () => {
  it("shows a message to the user", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mutationFailed("save the weight")(new Error("network"));
    expect(getNotice()).toBe(
      "Could not save the weight. Your change may not be saved."
    );
  });

  it("tells subscribers and stops after unsubscribe", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const listener = vi.fn();
    const unsubscribe = subscribeNotice(listener);
    mutationFailed("save the weight")(new Error("x"));
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    clearNotice();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
