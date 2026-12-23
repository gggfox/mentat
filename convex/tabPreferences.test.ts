// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { ErrorMessage } from "./lib";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

function setup() {
  const t = convexTest(schema, modules);
  return {
    t,
    user: t.withIdentity({ subject: "user" }),
    otherUser: t.withIdentity({ subject: "other-user" }),
  };
}

const PINS = ["weight", "trips", "habits", "profile"];

describe("tab preferences", () => {
  it("returns null before the user chooses", async () => {
    const { user } = setup();
    expect(await user.query(api.tabPreferences.getPinned, {})).toBeNull();
  });

  it("keeps the order that the user sets, and replaces it on a second save", async () => {
    const { user } = setup();
    await user.mutation(api.tabPreferences.setPinned, { pinned: PINS });
    expect(await user.query(api.tabPreferences.getPinned, {})).toEqual(PINS);
    await user.mutation(api.tabPreferences.setPinned, { pinned: ["trips", "habits", "review", "weight"] });
    expect(await user.query(api.tabPreferences.getPinned, {})).toEqual(["trips", "habits", "review", "weight"]);
  });

  it("does not show or change the pins of another user", async () => {
    const { t, user, otherUser } = setup();
    await user.mutation(api.tabPreferences.setPinned, { pinned: PINS });
    expect(await otherUser.query(api.tabPreferences.getPinned, {})).toBeNull();

    await otherUser.mutation(api.tabPreferences.setPinned, { pinned: ["trips", "habits", "review", "weight"] });
    expect(await user.query(api.tabPreferences.getPinned, {})).toEqual(PINS);
    expect(await t.run((ctx) => ctx.db.query("tabPreferences").collect())).toHaveLength(2);
  });

  it("refuses a caller who is not signed in", async () => {
    const { t } = setup();
    await expect(t.query(api.tabPreferences.getPinned, {})).rejects.toThrow(ErrorMessage.NotAuthenticated);
    await expect(t.mutation(api.tabPreferences.setPinned, { pinned: PINS })).rejects.toThrow(
      ErrorMessage.NotAuthenticated,
    );
  });

  it.each([
    [["trips", "habits", "review"]],
    [["trips", "habits", "review", "weight", "profile"]],
    [["trips", "trips", "review", "weight"]],
    [["trips", "habits", "review", "unknown"]],
  ])("refuses the list %j", async (pinned) => {
    const { user } = setup();
    await expect(user.mutation(api.tabPreferences.setPinned, { pinned })).rejects.toThrow(
      ErrorMessage.InvalidPinnedTabs,
    );
  });

  it("refuses an admin-only section for a member and allows it for an admin", async () => {
    const { t, user } = setup();
    const withLibrary = ["library", "habits", "review", "weight"];
    await expect(user.mutation(api.tabPreferences.setPinned, { pinned: withLibrary })).rejects.toThrow(
      ErrorMessage.NotAuthorized,
    );
    await t.run((ctx) => ctx.db.insert("userRoles", { userId: "user", role: "admin" }));
    await user.mutation(api.tabPreferences.setPinned, { pinned: withLibrary });
    expect(await user.query(api.tabPreferences.getPinned, {})).toEqual(withLibrary);
  });
});
