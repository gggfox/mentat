// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { GROCERY_LIMITS, GroceryError, MAX_PRICE, MAX_QUANTITY, TripStatus } from "./groceries/rules";
import { ErrorMessage, Role } from "./lib";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const USER = "admin-user";
const OTHER_USER = "other-admin-user";

beforeEach(() => {
  vi.stubEnv("CONVEX_SITE_URL", "https://test.convex.site");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const newTest = () => convexTest(schema, modules);
type Test = ReturnType<typeof newTest>;
type Args = Record<string, unknown>;

const responseSchema = z.object({
  result: z.object({
    isError: z.boolean().optional(),
    content: z.array(z.object({ text: z.string() })).min(1),
  }),
});
const tripSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
  itemCount: z.number(),
  checkedCount: z.number(),
  withoutPriceCount: z.number(),
  total: z.number(),
});
const lineSchema = z.object({
  id: z.string(),
  itemId: z.string(),
  name: z.string(),
  unit: z.string().optional(),
  quantity: z.number(),
  price: z.number().optional(),
  lineTotal: z.number().optional(),
  checked: z.boolean(),
});
const fullTripSchema = tripSchema.extend({ items: z.array(lineSchema) });
const changeSchema = z.object({ trip: tripSchema, item: lineSchema });
const addSchema = changeSchema.extend({ alreadyOnTrip: z.boolean(), newItem: z.boolean() });
const createdSchema = z.object({ id: z.string(), name: z.string(), duplicate: z.boolean() });
const ambiguousSchema = z.object({
  ambiguous: z.enum(["trip", "item"]),
  matchCount: z.number(),
  candidates: z.array(z.object({ id: z.string(), name: z.string() })),
});

async function callTool(t: Test, token: string, name: string, args: Args) {
  const response = await t.fetch("/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const { result } = responseSchema.parse(await response.json());
  return { isError: result.isError ?? false, text: result.content[0]?.text ?? "" };
}

async function setup() {
  const t = newTest();
  await t.run(async (ctx) => {
    await ctx.db.insert("userRoles", { userId: USER, role: Role.Admin });
    await ctx.db.insert("userRoles", { userId: OTHER_USER, role: Role.Admin });
  });
  const { token } = await t.withIdentity({ subject: USER }).action(api.accessTokens.create, { name: "Test" });
  const call = async <T>(shape: z.ZodType<T>, name: string, args: Args): Promise<T> => {
    const result = await callTool(t, token, name, args);
    expect(result.isError, result.text).toBe(false);
    return shape.parse(JSON.parse(result.text));
  };
  const fail = async (name: string, args: Args): Promise<string> => {
    const result = await callTool(t, token, name, args);
    expect(result.isError, result.text).toBe(true);
    return result.text;
  };
  return { t, call, fail };
}

function insertTrip(t: Test, userId: string, name: string, status: TripStatus = TripStatus.Planning) {
  return t.run((ctx) => ctx.db.insert("trips", { name, createdAt: 1, status, userId, localId: `${userId}-${name}` }));
}

function insertItem(t: Test, userId: string, name: string) {
  return t.run((ctx) => ctx.db.insert("items", { name, pricingType: "unit", unit: "each", userId }));
}

function insertLine(t: Test, userId: string, tripId: Id<"trips">, itemId: Id<"items">) {
  return t.run((ctx) => ctx.db.insert("tripItems", { tripId, itemId, quantity: 1, checked: false, userId }));
}

function snapshot(t: Test) {
  return t.run(async (ctx) => ({
    trips: await ctx.db.query("trips").collect(),
    items: await ctx.db.query("items").collect(),
    tripItems: await ctx.db.query("tripItems").collect(),
  }));
}

describe("a grocery trip by voice", () => {
  it("creates a Trip, adds Items, changes them, and completes the Trip", async () => {
    const { t, call } = await setup();
    const trip = await call(createdSchema, "create_trip", { name: " Costco " });
    expect(trip).toMatchObject({ name: "Costco", duplicate: false });

    const added = await call(addSchema, "add_trip_item", { trip: "costco", item: "Milk", quantity: 2, price: 25.5 });
    expect(added).toMatchObject({ newItem: true, alreadyOnTrip: false, item: { unit: "each", lineTotal: 51 } });
    await call(addSchema, "add_trip_item", { trip: trip.id, item: "Ham", pricingType: "weight", quantity: 0.5 });

    const checked = await call(changeSchema, "update_trip_item", { trip: "Costco", item: "MILK", checked: true });
    expect(checked.item).toMatchObject({ checked: true, quantity: 2, price: 25.5 });
    const priced = await call(changeSchema, "update_trip_item", { trip: "Costco", item: "ham", price: 100 });
    expect(priced.trip).toMatchObject({ itemCount: 2, checkedCount: 1, withoutPriceCount: 0, total: 101 });
    const unchecked = await call(changeSchema, "update_trip_item", {
      trip: "Costco",
      item: added.item.id,
      checked: false,
      quantity: 3,
    });
    expect(unchecked.item).toMatchObject({ checked: false, quantity: 3 });

    const removed = await call(z.object({ trip: tripSchema, removed: lineSchema }), "remove_trip_item", {
      trip: "Costco",
      item: "Ham",
    });
    expect(removed).toMatchObject({ removed: { name: "Ham", unit: "kg" }, trip: { itemCount: 1, total: 76.5 } });
    expect((await snapshot(t)).items).toHaveLength(2);

    expect(await call(tripSchema, "set_trip_status", { trip: "Costco", status: "completed" })).toMatchObject({
      status: "completed",
    });
    const full = await call(fullTripSchema, "get_trip", { trip: "Costco" });
    expect(full).toMatchObject({ status: "completed", total: 76.5, items: [{ name: "Milk", quantity: 3 }] });
  });

  it("lists the newest Trips first, with a status filter and a limit", async () => {
    const { t, call, fail } = await setup();
    await insertTrip(t, USER, "Old", TripStatus.Completed);
    await call(createdSchema, "create_trip", { name: "New" });
    const list = z.array(z.object({ name: z.string() }));
    const names = async (args: Args) => (await call(list, "list_trips", args)).map((trip) => trip.name);

    expect(await names({})).toEqual(["New", "Old"]);
    expect(await names({ status: "completed" })).toEqual(["Old"]);
    expect(await names({ limit: 1 })).toEqual(["New"]);
    await fail("list_trips", { limit: GROCERY_LIMITS.maxTripList + 1 });
  });

  it("returns the open Trip when the name is already in use, and makes a new one after it is completed", async () => {
    const { t, call } = await setup();
    const first = await call(createdSchema, "create_trip", { name: "Weekly" });
    expect(await call(createdSchema, "create_trip", { name: "weekly" })).toMatchObject({
      id: first.id,
      duplicate: true,
    });
    await call(tripSchema, "set_trip_status", { trip: first.id, status: "completed" });
    expect((await call(createdSchema, "create_trip", { name: "Weekly" })).duplicate).toBe(false);
    expect((await snapshot(t)).trips).toHaveLength(2);
  });

  it("reuses an Item by name, ignoring case, and does not add it to the Trip twice", async () => {
    const { t, call } = await setup();
    const itemId = await insertItem(t, USER, "Whole Milk");
    await insertTrip(t, USER, "Costco");

    const first = await call(addSchema, "add_trip_item", { trip: "Costco", item: "whole  milk", quantity: 2 });
    expect(first).toMatchObject({ newItem: false, item: { itemId } });
    const second = await call(addSchema, "add_trip_item", { trip: "Costco", item: itemId, quantity: 5 });
    expect(second).toMatchObject({ alreadyOnTrip: true, item: { id: first.item.id, quantity: 2 } });

    const rows = await snapshot(t);
    expect([rows.items.length, rows.tripItems.length]).toEqual([1, 1]);
  });

  it("refuses to change the Items of a completed Trip until it is open again", async () => {
    const { t, call, fail } = await setup();
    const tripId = await insertTrip(t, USER, "Costco", TripStatus.Completed);
    await insertLine(t, USER, tripId, await insertItem(t, USER, "Milk"));
    const milk = { trip: "Costco", item: "Milk" };

    expect(await fail("add_trip_item", { trip: "Costco", item: "Eggs" })).toBe(GroceryError.TripCompleted);
    expect(await fail("update_trip_item", { ...milk, checked: true })).toBe(GroceryError.TripCompleted);
    expect(await fail("remove_trip_item", milk)).toBe(GroceryError.TripCompleted);

    await call(tripSchema, "set_trip_status", { trip: "Costco", status: "planning" });
    expect((await call(changeSchema, "update_trip_item", { ...milk, checked: true })).item.checked).toBe(true);
  });
});

describe("an ambiguous name", () => {
  it("returns the Trips and changes nothing", async () => {
    const { t, call } = await setup();
    await insertTrip(t, USER, "Costco");
    await insertTrip(t, USER, "costco", TripStatus.Completed);
    const before = await snapshot(t);

    const trip = "COSTCO";
    for (const [tool, args] of [
      ["get_trip", { trip }],
      ["add_trip_item", { trip, item: "Milk" }],
      ["update_trip_item", { trip, item: "Milk", checked: true }],
      ["remove_trip_item", { trip, item: "Milk" }],
      ["set_trip_status", { trip, status: "completed" }],
    ] satisfies [string, Args][]) {
      expect(await call(ambiguousSchema, tool, args), tool).toMatchObject({ ambiguous: "trip", matchCount: 2 });
    }
    expect(await snapshot(t)).toEqual(before);
  });

  it("returns a similar Item as a candidate, also when there is only one", async () => {
    const { t, call } = await setup();
    const tripId = await insertTrip(t, USER, "Costco");
    const lineId = await insertLine(t, USER, tripId, await insertItem(t, USER, "Limón verde"));
    const before = await snapshot(t);

    const args = { trip: "Costco", item: "limon" };
    expect(await call(ambiguousSchema, "update_trip_item", { ...args, checked: true })).toMatchObject({
      ambiguous: "item",
      candidates: [{ id: lineId, name: "Limón verde" }],
    });
    await call(ambiguousSchema, "remove_trip_item", args);
    expect(await snapshot(t)).toEqual(before);
  });

  it("does not stop add_trip_item when the Item name is only similar", async () => {
    const { t, call } = await setup();
    await insertTrip(t, USER, "Costco");
    await insertItem(t, USER, "Oat milk");
    expect(await call(addSchema, "add_trip_item", { trip: "Costco", item: "Milk" })).toMatchObject({
      newItem: true,
      item: { name: "Milk" },
    });
  });

  it("returns the Items with the same name when it adds one, with a limit on the candidates", async () => {
    const { t, call } = await setup();
    await insertTrip(t, USER, "Costco");
    const count = GROCERY_LIMITS.maxCandidates + 1;
    for (let i = 0; i < count; i++) await insertItem(t, USER, "Milk");

    const result = await call(ambiguousSchema, "add_trip_item", { trip: "Costco", item: "milk" });
    expect(result).toMatchObject({ ambiguous: "item", matchCount: count });
    expect(result.candidates).toHaveLength(GROCERY_LIMITS.maxCandidates);

    const item = result.candidates[0]?.id;
    expect(await call(addSchema, "add_trip_item", { trip: "Costco", item })).toMatchObject({ item: { itemId: item } });
  });
});

describe("the limits and the errors", () => {
  it("refuses wrong values and changes nothing", async () => {
    const { t, fail } = await setup();
    const tripId = await insertTrip(t, USER, "Costco");
    await insertLine(t, USER, tripId, await insertItem(t, USER, "Milk"));
    const before = await snapshot(t);

    const long = "x".repeat(GROCERY_LIMITS.maxNameLength + 1);
    const milk = { trip: "Costco", item: "Milk" };
    const eggs = { trip: "Costco", item: "Eggs" };
    for (const [tool, args] of [
      ["create_trip", { name: "  " }],
      ["create_trip", { name: long }],
      ["get_trip", { trip: long }],
      ["add_trip_item", { trip: "Costco", item: " " }],
      ["add_trip_item", { trip: "Costco", item: long }],
      ["add_trip_item", { ...eggs, quantity: 0 }],
      ["add_trip_item", { ...eggs, price: -1 }],
      ["add_trip_item", { ...eggs, unit: "x".repeat(GROCERY_LIMITS.maxUnitLength + 1) }],
      ["add_trip_item", { ...eggs, category: "x".repeat(GROCERY_LIMITS.maxCategoryLength + 1) }],
      ["add_trip_item", { ...eggs, emoji: "x".repeat(GROCERY_LIMITS.maxEmojiLength + 1) }],
      ["update_trip_item", { ...milk, quantity: MAX_QUANTITY + 1 }],
      ["update_trip_item", { ...milk, price: MAX_PRICE + 1 }],
      ["set_trip_status", { trip: "Costco", status: "deleted" }],
    ] satisfies [string, Args][]) {
      await fail(tool, args);
    }
    expect(await fail("update_trip_item", milk)).toBe(GroceryError.NothingToChange);
    expect(await snapshot(t)).toEqual(before);
  });

  it("gives a clear error for a name or an ID that does not exist", async () => {
    const { t, fail } = await setup();
    const tripId = await insertTrip(t, USER, "Costco");
    const lineId = await insertLine(t, USER, tripId, await insertItem(t, USER, "Milk"));

    expect(await fail("get_trip", { trip: "Walmart" })).toBe(ErrorMessage.TripNotFound);
    expect(await fail("remove_trip_item", { trip: "Costco", item: "Eggs" })).toBe(ErrorMessage.TripItemNotFound);
    expect(await fail("add_trip_item", { trip: "Costco", item: lineId })).toBe(ErrorMessage.ItemNotFound);
  });

  it("refuses an Item over the limit of a Trip", async () => {
    const { t, fail } = await setup();
    const tripId = await insertTrip(t, USER, "Costco");
    const itemId = await insertItem(t, USER, "Milk");
    await t.run(async (ctx) => {
      for (let i = 0; i < GROCERY_LIMITS.maxItemsPerTrip; i++) {
        await ctx.db.insert("tripItems", { tripId, itemId, quantity: 1, checked: false, userId: USER });
      }
    });
    expect(await fail("add_trip_item", { trip: "Costco", item: "Eggs" })).toBe(GroceryError.TripFull);
  });

  it("refuses a new Item over the limit of a user", async () => {
    const { t, fail } = await setup();
    await insertTrip(t, USER, "Costco");
    await t.run(async (ctx) => {
      for (let i = 0; i < GROCERY_LIMITS.maxItemsPerUser; i++) {
        await ctx.db.insert("items", { name: `Item ${i}`, pricingType: "unit", unit: "each", userId: USER });
      }
    });
    expect(await fail("add_trip_item", { trip: "Costco", item: "Eggs" })).toBe(GroceryError.TooManyItems);
  });
});

describe("the data of another user", () => {
  async function seed() {
    const base = await setup();
    const { t } = base;
    const ownTripId = await insertTrip(t, USER, "Costco");
    const ownLineId = await insertLine(t, USER, ownTripId, await insertItem(t, USER, "Milk"));
    const otherTripId = await insertTrip(t, OTHER_USER, "Secret trip");
    const otherItemId = await insertItem(t, OTHER_USER, "Secret item");
    const otherLineId = await insertLine(t, OTHER_USER, otherTripId, otherItemId);
    return { ...base, ownTripId, ownLineId, otherTripId, otherItemId, otherLineId };
  }

  it("is not in list_trips", async () => {
    const { call } = await seed();
    const trips = await call(z.array(z.object({ name: z.string() })), "list_trips", {});
    expect(trips.map((trip) => trip.name)).toEqual(["Costco"]);
  });

  it("is not found by name or by ID, and does not change", async () => {
    const { t, fail, otherTripId, otherItemId, otherLineId } = await seed();
    const before = await snapshot(t);

    for (const trip of ["Secret trip", "secret", otherTripId]) {
      for (const [tool, args] of [
        ["get_trip", { trip }],
        ["add_trip_item", { trip, item: "Milk" }],
        ["update_trip_item", { trip, item: otherLineId, checked: true }],
        ["remove_trip_item", { trip, item: otherLineId }],
        ["set_trip_status", { trip, status: "completed" }],
      ] satisfies [string, Args][]) {
        expect(await fail(tool, args), `${tool} ${trip}`).toBe(ErrorMessage.TripNotFound);
      }
    }
    for (const item of ["Secret item", otherItemId, otherLineId]) {
      const args = { trip: "Costco", item };
      expect(await fail("update_trip_item", { ...args, price: 1 })).toBe(ErrorMessage.TripItemNotFound);
      expect(await fail("remove_trip_item", args)).toBe(ErrorMessage.TripItemNotFound);
    }
    expect(await fail("add_trip_item", { trip: "Costco", item: otherItemId })).toBe(ErrorMessage.ItemNotFound);
    expect(await snapshot(t)).toEqual(before);
  });

  it("does not block a Trip or an Item with the same name", async () => {
    const { t, call, otherTripId, otherItemId } = await seed();
    const trip = await call(createdSchema, "create_trip", { name: "Secret trip" });
    expect(trip.duplicate).toBe(false);
    expect(trip.id).not.toBe(otherTripId);
    const added = await call(addSchema, "add_trip_item", { trip: trip.id, item: "Secret item" });
    expect(added.newItem).toBe(true);
    expect(added.item.itemId).not.toBe(otherItemId);
    expect((await snapshot(t)).items.filter((item) => item.userId === OTHER_USER)).toHaveLength(1);
  });

  it("stays hidden when an old row mixes two users", async () => {
    const { t, call, ownTripId, ownLineId, otherItemId } = await seed();
    await insertLine(t, OTHER_USER, ownTripId, otherItemId);
    const mixedId = await insertLine(t, USER, ownTripId, otherItemId);

    const trip = await call(fullTripSchema, "get_trip", { trip: "Costco" });
    expect(trip.items.map(({ id, name }) => [id, name])).toEqual([
      [ownLineId, "Milk"],
      [mixedId, "Unknown"],
    ]);
  });
});
