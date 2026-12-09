// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ErrorMessage } from "./lib";
import schema from "./schema";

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

function insertTrip(t: TestConvex, userId: string, name: string) {
  return t.run((ctx) =>
    ctx.db.insert("trips", {
      name,
      createdAt: 1,
      status: "planning",
      userId,
    })
  );
}

function insertItem(t: TestConvex, userId: string) {
  return t.run((ctx) =>
    ctx.db.insert("items", {
      name: "Milk",
      pricingType: "unit",
      unit: "l",
      userId,
    })
  );
}

function insertTripItem(
  t: TestConvex,
  userId: string,
  tripId: Id<"trips">,
  itemId: Id<"items">,
  price: number
) {
  return t.run((ctx) =>
    ctx.db.insert("tripItems", {
      tripId,
      itemId,
      quantity: 1,
      price,
      checked: false,
      userId,
    })
  );
}

function countTripItems(t: TestConvex) {
  return t.run(async (ctx) => (await ctx.db.query("tripItems").collect()).length);
}

describe("tripItems.add", () => {
  it("adds a Trip Item for the caller's own Trip and Item", async () => {
    const { t, user } = setup();
    const tripId = await insertTrip(t, USER, "Groceries");
    const itemId = await insertItem(t, USER);

    await user.mutation(api.tripItems.add, { tripId, itemId, quantity: 2 });

    expect(await countTripItems(t)).toBe(1);
  });

  it("refuses a Trip of another user", async () => {
    const { t, otherUser } = setup();
    const tripId = await insertTrip(t, USER, "Groceries");
    const itemId = await insertItem(t, OTHER_USER);

    await expect(
      otherUser.mutation(api.tripItems.add, { tripId, itemId, quantity: 1 })
    ).rejects.toThrow(ErrorMessage.TripNotFound);
    expect(await countTripItems(t)).toBe(0);
  });

  it("refuses an Item of another user", async () => {
    const { t, otherUser } = setup();
    const tripId = await insertTrip(t, OTHER_USER, "Groceries");
    const itemId = await insertItem(t, USER);

    await expect(
      otherUser.mutation(api.tripItems.add, { tripId, itemId, quantity: 1 })
    ).rejects.toThrow(ErrorMessage.ItemNotFound);
    expect(await countTripItems(t)).toBe(0);
  });
});

describe("the Trip Item queries", () => {
  async function seedForeignRow() {
    const { t, user } = setup();
    const tripId = await insertTrip(t, USER, "Groceries");
    const otherTripId = await insertTrip(t, OTHER_USER, "Secret trip");
    const itemId = await insertItem(t, USER);
    const ownId = await insertTripItem(t, USER, tripId, itemId, 10);
    await insertTripItem(t, OTHER_USER, tripId, itemId, 99);
    await insertTripItem(t, OTHER_USER, otherTripId, itemId, 77);
    return { user, tripId, itemId, ownId };
  }

  it("getByTrip returns only the caller's Trip Items", async () => {
    const { user, tripId, ownId } = await seedForeignRow();

    const rows = await user.query(api.tripItems.getByTrip, { tripId });

    expect(rows.map((row) => row._id)).toEqual([ownId]);
  });

  it("priceHistory returns only the caller's prices", async () => {
    const { user, itemId } = await seedForeignRow();

    const history = await user.query(api.tripItems.priceHistory, { itemId });

    expect(history.map((entry) => entry.price)).toEqual([10]);
  });

  it("lastPrice ignores the prices of other users", async () => {
    const { user, itemId } = await seedForeignRow();

    expect(await user.query(api.tripItems.lastPrice, { itemId })).toBe(10);
  });
});
