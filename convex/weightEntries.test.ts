// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import { ErrorMessage } from "./lib";
import schema from "./schema";
import { UNIT_BACKFILL_BATCH, type WeightUnit } from "./weightRules";

const modules = import.meta.glob("./**/*.ts");

const USER = "user";
const OTHER_USER = "other-user";

function setup() {
  const t = convexTest(schema, modules);
  return {
    t,
    user: t.withIdentity({ subject: USER }),
    otherUser: t.withIdentity({ subject: OTHER_USER }),
  };
}

type TestConvex = ReturnType<typeof setup>["t"];

function insertEntry(t: TestConvex, userId: string, weight: number, unit?: WeightUnit) {
  return t.run((ctx) =>
    ctx.db.insert("weightEntries", { userId, weight, recordedAt: 1, ...(unit === undefined ? {} : { unit }) }),
  );
}

function allEntries(t: TestConvex) {
  return t.run((ctx) => ctx.db.query("weightEntries").collect());
}

describe("create", () => {
  it("keeps the number and the unit as typed", async () => {
    const { user } = setup();
    await user.mutation(api.weightEntries.create, { weight: 133.7, unit: "lb", recordedAt: 1 });
    expect(await user.query(api.weightEntries.getAll, {})).toMatchObject([{ weight: 133.7, unit: "lb" }]);
  });

  it("accepts an old client that sends no unit", async () => {
    const { user } = setup();
    await user.mutation(api.weightEntries.create, { weight: 61.3, recordedAt: 1, localId: "a" });
    const [entry] = await user.query(api.weightEntries.getAll, {});
    expect(entry).toMatchObject({ weight: 61.3, localId: "a" });
    expect(entry).not.toHaveProperty("unit");
  });

  it.each([
    [9.9, "kg"],
    [320.1, "kg"],
    [19.9, "lb"],
    [700.1, "lb"],
    [400, undefined],
    [Number.NaN, "kg"],
  ] as const)("rejects %d %s", async (weight, unit) => {
    const { t, user } = setup();
    const args = { weight, recordedAt: 1, ...(unit === undefined ? {} : { unit }) };
    await expect(user.mutation(api.weightEntries.create, args)).rejects.toThrow("Enter a weight from");
    expect(await allEntries(t)).toEqual([]);
  });

  it("rejects a time in the future", async () => {
    const { t, user } = setup();
    const future = Date.now() + 24 * 60 * 60 * 1000;
    await expect(user.mutation(api.weightEntries.create, { weight: 61, recordedAt: future })).rejects.toThrow(
      ErrorMessage.WeightDateInFuture,
    );
    expect(await allEntries(t)).toEqual([]);
  });

  it("accepts a number in lb that is above the kg limit", async () => {
    const { user } = setup();
    await user.mutation(api.weightEntries.create, { weight: 400, unit: "lb", recordedAt: 1 });
    expect(await user.query(api.weightEntries.getAll, {})).toMatchObject([{ weight: 400, unit: "lb" }]);
  });
});

describe("update", () => {
  it("keeps the stored unit when an old client sends no unit", async () => {
    const { t, user } = setup();
    const id = await insertEntry(t, USER, 400, "lb");
    await user.mutation(api.weightEntries.update, { id, weight: 399 });
    expect(await allEntries(t)).toMatchObject([{ weight: 399, unit: "lb" }]);
  });

  it("uses the kg limit for an entry without a unit", async () => {
    const { t, user } = setup();
    const id = await insertEntry(t, USER, 61);
    await expect(user.mutation(api.weightEntries.update, { id, weight: 400 })).rejects.toThrow("320 kg");
    await user.mutation(api.weightEntries.update, { id, weight: 62 });
    const [entry] = await allEntries(t);
    expect(entry).toMatchObject({ weight: 62 });
    expect(entry).not.toHaveProperty("unit");
  });

  it("sets the unit that the client sends", async () => {
    const { t, user } = setup();
    const id = await insertEntry(t, USER, 61);
    await user.mutation(api.weightEntries.update, { id, weight: 134, unit: "lb" });
    expect(await allEntries(t)).toMatchObject([{ weight: 134, unit: "lb" }]);
  });

  it("sets the time that the client sends", async () => {
    const { t, user } = setup();
    const id = await insertEntry(t, USER, 61, "kg");
    await user.mutation(api.weightEntries.update, { id, weight: 61, recordedAt: 5000 });
    expect(await allEntries(t)).toMatchObject([{ weight: 61, recordedAt: 5000 }]);
  });

  it("keeps the time when the client sends none", async () => {
    const { t, user } = setup();
    const id = await insertEntry(t, USER, 61, "kg");
    await user.mutation(api.weightEntries.update, { id, weight: 62 });
    expect(await allEntries(t)).toMatchObject([{ weight: 62, recordedAt: 1 }]);
  });

  it("rejects a time in the future", async () => {
    const { t, user } = setup();
    const id = await insertEntry(t, USER, 61, "kg");
    const future = Date.now() + 24 * 60 * 60 * 1000;
    await expect(user.mutation(api.weightEntries.update, { id, weight: 61, recordedAt: future })).rejects.toThrow(
      ErrorMessage.WeightDateInFuture,
    );
    expect(await allEntries(t)).toMatchObject([{ recordedAt: 1 }]);
  });

  it("refuses the entry of another user", async () => {
    const { t, otherUser } = setup();
    const id = await insertEntry(t, USER, 61, "kg");
    await expect(otherUser.mutation(api.weightEntries.update, { id, weight: 62 })).rejects.toThrow(
      ErrorMessage.WeightEntryNotFound,
    );
  });
});

describe("backfillUnit", () => {
  const run = (t: TestConvex, dryRun: boolean) =>
    t.mutation(internal.weightEntries.backfillUnit, { userId: USER, dryRun });

  async function seed(t: TestConvex) {
    await insertEntry(t, USER, 61.3);
    await insertEntry(t, USER, 1234.5);
    await insertEntry(t, USER, 134, "lb");
    await insertEntry(t, OTHER_USER, 140);
  }

  it("counts and changes nothing in a dry run", async () => {
    const { t } = setup();
    await seed(t);
    const before = await allEntries(t);
    expect(await run(t, true)).toEqual({ dryRun: true, withoutUnit: 2, changed: 0, more: false });
    expect(await allEntries(t)).toEqual(before);
  });

  it("sets kg only on entries of the user without a unit, and changes no number", async () => {
    const { t } = setup();
    await seed(t);
    const before = await allEntries(t);
    expect(await run(t, false)).toEqual({ dryRun: false, withoutUnit: 2, changed: 2, more: false });
    const expected = before.map((entry) =>
      entry.userId === USER && entry.unit === undefined ? { ...entry, unit: "kg" } : entry,
    );
    expect(await allEntries(t)).toEqual(expected);
  });

  it("changes nothing in a second run", async () => {
    const { t } = setup();
    await seed(t);
    await run(t, false);
    const after = await allEntries(t);
    expect(await run(t, false)).toEqual({ dryRun: false, withoutUnit: 0, changed: 0, more: false });
    expect(await allEntries(t)).toEqual(after);
  });

  it("stops at the batch limit and continues in the next run", async () => {
    const { t } = setup();
    await t.run(async (ctx) => {
      for (let i = 0; i <= UNIT_BACKFILL_BATCH; i++) {
        await ctx.db.insert("weightEntries", { userId: USER, weight: 61, recordedAt: i });
      }
    });
    expect(await run(t, false)).toMatchObject({ changed: UNIT_BACKFILL_BATCH, more: true });
    expect(await run(t, false)).toMatchObject({ changed: 1, more: false });
  });
});
