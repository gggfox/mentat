import { beforeEach, describe, expect, it, vi } from "vitest";
import { useGroceryStore } from "./groceryStore";

vi.hoisted(() => {
  vi.stubGlobal("localStorage", {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  });
});

const convexRow = (over: Record<string, unknown> = {}) => ({
  _id: "ti_1",
  localId: "ti-local",
  tripLocalId: "trip-local",
  itemLocalId: "item-local",
  quantity: 1,
  checked: false,
  ...over,
});

function mutations(removeTripItem: (args: unknown) => Promise<unknown>) {
  return {
    createItem: null,
    updateItem: null,
    createTrip: null,
    updateTripStatus: null,
    deleteTrip: null,
    addTripItem: null,
    updatePrice: null,
    updateQuantity: null,
    toggleChecked: null,
    removeTripItem,
  };
}

beforeEach(() => {
  useGroceryStore.setState({
    items: [],
    trips: [],
    tripItems: [{ localId: "ti-local", tripId: "trip-local", itemId: "item-local", quantity: 1, checked: false }],
    _removedTripItemIds: [],
    _syncingIds: new Set<string>(),
  });
});

describe("removeTripItem and sync", () => {
  it("keeps a removed Trip item without _id removed when Convex returns it", () => {
    const remove = vi.fn(() => Promise.resolve());
    useGroceryStore.getState()._setConvexMutations(mutations(remove));

    useGroceryStore.getState().removeTripItem("ti-local");
    useGroceryStore.getState()._mergeTripItems([convexRow()]);

    expect(useGroceryStore.getState().tripItems).toEqual([]);
    expect(remove).toHaveBeenCalledWith({ id: "ti_1" });
  });

  it("deletes the Convex row only once when the merge runs again", () => {
    const remove = vi.fn(() => Promise.resolve());
    useGroceryStore.getState()._setConvexMutations(mutations(remove));

    useGroceryStore.getState().removeTripItem("ti-local");
    useGroceryStore.getState()._mergeTripItems([convexRow()]);
    useGroceryStore.getState()._mergeTripItems([convexRow()]);

    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("keeps a removed Trip item with _id removed when an old snapshot returns it", () => {
    const remove = vi.fn(() => Promise.resolve());
    useGroceryStore.setState({ tripItems: [] });
    useGroceryStore.getState()._mergeTripItems([convexRow()]);
    useGroceryStore.getState()._setConvexMutations(mutations(remove));

    useGroceryStore.getState().removeTripItem("ti-local");
    useGroceryStore.getState()._mergeTripItems([convexRow()]);

    expect(useGroceryStore.getState().tripItems).toEqual([]);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("tries the Convex delete again on the next merge after a failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const remove = vi.fn().mockRejectedValueOnce(new Error("network")).mockResolvedValue(undefined);
    useGroceryStore.getState()._setConvexMutations(mutations(remove));

    useGroceryStore.getState().removeTripItem("ti-local");
    useGroceryStore.getState()._mergeTripItems([convexRow()]);
    await Promise.resolve();
    await Promise.resolve();
    useGroceryStore.getState()._mergeTripItems([convexRow()]);

    expect(remove).toHaveBeenCalledTimes(2);
  });

  it("still merges a Trip item that was never removed", () => {
    useGroceryStore.getState()._setConvexMutations(mutations(() => Promise.resolve()));
    useGroceryStore.getState()._mergeTripItems([convexRow({ localId: "other", _id: "ti_2" })]);
    expect(useGroceryStore.getState().tripItems.map((t) => t.localId)).toContain("other");
  });
});
