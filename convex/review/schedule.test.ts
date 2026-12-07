import { State } from "ts-fsrs";
import { describe, expect, it } from "vitest";
import { ScheduleState } from "./validators";

describe("ScheduleState", () => {
  it("matches the State values of ts-fsrs", () => {
    expect(ScheduleState).toEqual({ ...State });
  });
});
