import { z } from "zod";
import { internal } from "../_generated/api";
import { defineTool, type McpTool } from "../mcpTool";
import { GROCERY_LIMITS, GroceryError, MAX_PRICE, MAX_QUANTITY, PricingType, TripStatus } from "./rules";

const AMBIGUOUS =
  "If a name matches more than one row or is only similar, the tool changes nothing and returns ambiguous with candidates: ask the user, then use the id.";

const nameField = z.string().trim().min(1).max(GROCERY_LIMITS.maxNameLength);
const tripField = nameField.describe("The Trip name, ignoring case, or the Trip ID.");
const tripItemField = nameField.describe(
  "The name of an Item on the Trip, ignoring case, or the id of the row from get_trip.",
);
const quantityField = z.number().positive().max(MAX_QUANTITY);
const priceField = z
  .number()
  .min(0)
  .max(MAX_PRICE)
  .describe("The price of one unit (for example one piece or one kg), not the price of the full line.");
const statusField = z.enum([TripStatus.Planning, TripStatus.Completed]);

const listTrips = defineTool({
  name: "list_trips",
  description:
    "Lists the grocery Trips of the user, the newest first. Each Trip has id, name, status and createdAt (a time in milliseconds). A planning Trip is open.",
  inputSchema: {
    status: statusField.optional().describe("Returns only Trips with this status."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(GROCERY_LIMITS.maxTripList)
      .optional()
      .describe(`The maximum count of Trips. The default is ${GROCERY_LIMITS.defaultTripList}.`),
  },
  run: async ({ status, limit }, { ctx, userId }) =>
    await ctx.runQuery(internal.groceries.store.listTrips, {
      userId,
      limit: limit ?? GROCERY_LIMITS.defaultTripList,
      ...(status === undefined ? {} : { status }),
    }),
});

const getTrip = defineTool({
  name: "get_trip",
  description: `Gets one grocery Trip with its Items, quantities, prices, checked state and total. The total counts only Items with a price. ${AMBIGUOUS}`,
  inputSchema: { trip: tripField },
  run: async ({ trip }, { ctx, userId }) => await ctx.runQuery(internal.groceries.store.getTrip, { userId, trip }),
});

const createTrip = defineTool({
  name: "create_trip",
  description:
    "Creates an open grocery Trip. If an open Trip already has this name, returns that Trip and duplicate: true.",
  inputSchema: { name: nameField.describe("The Trip name.") },
  run: async ({ name }, { ctx, userId }) =>
    await ctx.runMutation(internal.groceries.store.createTrip, { userId, name }),
});

const addTripItem = defineTool({
  name: "add_trip_item",
  description: `Adds one Item to an open Trip. It uses the Item of the user with this name, ignoring case, or creates the Item (newItem: true). If the Item is already on the Trip, nothing changes and it returns alreadyOnTrip: true: use update_trip_item to change the quantity. An Item name that is only similar creates a new Item, so use get_trip first if you are not sure. Returns the row and the new Trip total. If the Trip name is ambiguous, or more than one Item has this name, the tool changes nothing and returns ambiguous with candidates: ask the user, then use the id.`,
  inputSchema: {
    trip: tripField,
    item: nameField.describe("The Item name, or the itemId of an existing Item."),
    quantity: quantityField.optional().describe("The default is 1."),
    price: priceField.exactOptional(),
    pricingType: z
      .enum([PricingType.Unit, PricingType.Weight])
      .exactOptional()
      .describe("Only for a new Item: sold by unit or by weight. The default is unit."),
    unit: z
      .string()
      .trim()
      .min(1)
      .max(GROCERY_LIMITS.maxUnitLength)
      .exactOptional()
      .describe("Only for a new Item. The default is each, or kg for weight."),
    category: z
      .string()
      .trim()
      .min(1)
      .max(GROCERY_LIMITS.maxCategoryLength)
      .exactOptional()
      .describe("Only for a new Item, for example Produce."),
    emoji: z
      .string()
      .trim()
      .min(1)
      .max(GROCERY_LIMITS.maxEmojiLength)
      .exactOptional()
      .describe("Only for a new Item: one emoji."),
  },
  run: async ({ quantity, ...args }, { ctx, userId }) =>
    await ctx.runMutation(internal.groceries.store.addTripItem, { userId, quantity: quantity ?? 1, ...args }),
});

const updateTripItem = defineTool({
  name: "update_trip_item",
  description: `Changes one Item on an open Trip: its quantity, its price, or its checked state. Set checked to true when the user puts the Item in the cart, and to false to uncheck it. A field that you do not give stays as it is. Returns the row and the new Trip total. ${AMBIGUOUS}`,
  inputSchema: {
    trip: tripField,
    item: tripItemField,
    quantity: quantityField.exactOptional().describe("The new full quantity, not the quantity to add."),
    price: priceField.exactOptional(),
    checked: z.boolean().exactOptional(),
  },
  run: async ({ trip, item, ...changes }, { ctx, userId }) => {
    if (Object.keys(changes).length === 0) throw new Error(GroceryError.NothingToChange);
    return await ctx.runMutation(internal.groceries.store.updateTripItem, { userId, trip, item, changes });
  },
});

const removeTripItem = defineTool({
  name: "remove_trip_item",
  description: `Removes one Item from an open Trip. The Item stays in the list of Items of the user. To mark an Item as bought, use update_trip_item with checked. ${AMBIGUOUS}`,
  inputSchema: { trip: tripField, item: tripItemField },
  run: async ({ trip, item }, { ctx, userId }) =>
    await ctx.runMutation(internal.groceries.store.removeTripItem, { userId, trip, item }),
});

const setTripStatus = defineTool({
  name: "set_trip_status",
  description: `Completes a Trip (completed) or reopens it (planning). ${AMBIGUOUS}`,
  inputSchema: { trip: tripField, status: statusField },
  run: async ({ trip, status }, { ctx, userId }) =>
    await ctx.runMutation(internal.groceries.store.setTripStatus, { userId, trip, status }),
});

export const tripTools: McpTool[] = [
  listTrips,
  getTrip,
  createTrip,
  addTripItem,
  updateTripItem,
  removeTripItem,
  setTripStatus,
];
