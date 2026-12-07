import { afterEach, describe, expect, it, vi } from "vitest";
import { clearNotice, getNotice } from "@/lib/notice";
import { useHabitStore } from "./habitStore";

vi.hoisted(() => {
  vi.stubGlobal("localStorage", {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  });
});

const failing = () => Promise.reject(new Error("network"));

afterEach(() => {
  clearNotice();
  vi.restoreAllMocks();
});

describe("habitStore mutation errors", () => {
  it("shows an error to the user when createHabit fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    useHabitStore.getState()._setConvexMutations({
      createHabit: failing,
      updateHabit: null,
      removeHabit: null,
      upsertEntry: null,
      removeEntry: null,
    });

    useHabitStore.getState().addHabit({ name: "Run", color: "#fff", type: "progress" });
    await new Promise((r) => setTimeout(r, 0));

    expect(getNotice()).toContain("Could not save the habit");
  });
});
