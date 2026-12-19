// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import schema from "../../convex/schema";
import { useGroceryStore } from "./groceryStore";

vi.hoisted(() => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});

const modules = import.meta.glob("../../convex/**/*.ts");
const userId = "user";

beforeEach(() => {
  useGroceryStore.setState({ items: [], trips: [], tripItems: [] });
});

function setup() {
  const t = convexTest(schema, modules);
  const user = t.withIdentity({ subject: userId });
  const sync = async () => {
    const store = useGroceryStore.getState();
    store._mergeItems(await user.query(api.items.getAll, {}));
    store._mergeTrips(await user.query(api.trips.getAll, {}));
    store._mergeTripItems(await user.query(api.tripItems.getAll, {}));
    return useGroceryStore.getState();
  };
  return { t, user, sync };
}

describe("the app sync with rows that the MCP server makes", () => {
  it("adds each row one time, next to a row that the app did not push yet", async () => {
    const { t, user, sync } = setup();
    useGroceryStore.getState().createTrip("Made offline");

    await t.mutation(internal.groceries.store.createTrip, { userId, name: "Costco" });
    for (const item of ["Milk", "Eggs"]) {
      await t.mutation(internal.groceries.store.addTripItem, { userId, trip: "Costco", item, quantity: 1 });
    }
    await sync();
    await t.mutation(internal.groceries.store.updateTripItem, {
      userId,
      trip: "Costco",
      item: "Milk",
      changes: { checked: true, price: 30 },
    });
    const state = await sync();

    expect(state.trips.map((trip) => trip.name)).toEqual(["Made offline", "Costco"]);
    const costco = state.trips.find((trip) => trip.name === "Costco");
    const lines = state.getTripItems(costco?.localId ?? "");
    expect(lines.map((line) => [line.item?.name, line.checked, line.price])).toEqual([
      ["Milk", true, 30],
      ["Eggs", false, undefined],
    ]);

    const rows = [
      ...(await user.query(api.trips.getAll, {})),
      ...(await user.query(api.items.getAll, {})),
      ...(await user.query(api.tripItems.getAll, {})),
    ];
    const localIds = rows.map((row) => row.localId);
    expect(localIds.every((id) => id?.startsWith("local_"))).toBe(true);
    expect(new Set(localIds).size).toBe(5);
  });

  it("shows an Item that the MCP server adds to an old Trip with no localId", async () => {
    const { t, sync } = setup();
    const tripId = await t.run(async (ctx) => {
      await ctx.db.insert("items", { name: "Milk", pricingType: "unit", unit: "each", userId });
      return await ctx.db.insert("trips", { name: "Old", createdAt: 1, status: "planning", userId });
    });
    await t.mutation(internal.groceries.store.addTripItem, { userId, trip: "Old", item: "milk", quantity: 1 });

    const state = await sync();
    expect(state.getTripItems(tripId).map((line) => line.item?.name)).toEqual(["Milk"]);
  });

  it("removes the row in the app when the MCP server removes it", async () => {
    const { t, sync } = setup();
    await t.mutation(internal.groceries.store.createTrip, { userId, name: "Costco" });
    const line = { userId, trip: "Costco", item: "Milk" };
    await t.mutation(internal.groceries.store.addTripItem, { ...line, quantity: 1 });
    expect((await sync()).tripItems).toHaveLength(1);
    await t.mutation(internal.groceries.store.removeTripItem, line);
    expect((await sync()).tripItems).toHaveLength(0);
  });
});
