import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGroceryStore } from "./groceryStore";

vi.hoisted(() => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});

const convexTrip = () => ({
  _id: "trip_1",
  localId: "trip-local",
  name: "Weekly",
  createdAt: 1,
  status: "planning",
});

function mutations(deleteTrip: (args: unknown) => Promise<unknown>) {
  return {
    createItem: null,
    updateItem: null,
    createTrip: null,
    updateTripStatus: null,
    deleteTrip,
    addTripItem: null,
    updatePrice: null,
    updateQuantity: null,
    toggleChecked: null,
    removeTripItem: null,
  };
}

const tripIds = () => useGroceryStore.getState().trips.map((t) => t.localId);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  useGroceryStore.setState({
    items: [],
    trips: [],
    tripItems: [],
    _removedTripIds: [],
    _syncingIds: new Set<string>(),
  });
  useGroceryStore.getState()._mergeTrips([convexTrip()]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("trip delete with the real store", () => {
  it("does not bring the trip back when the Convex delete was lost", () => {
    useGroceryStore.getState()._setConvexMutations(mutations(() => Promise.reject(new Error("offline"))));
    useGroceryStore.getState().deleteTrip("trip-local");
    useGroceryStore.getState()._mergeTrips([convexTrip()]);
    expect(tripIds()).toEqual([]);
  });

  it("hides the trip after a restart and retries the delete", () => {
    const del = vi.fn(() => Promise.resolve());
    useGroceryStore.setState({ _removedTripIds: ["trip-local"], trips: [] });
    useGroceryStore.getState()._setConvexMutations(mutations(del));
    useGroceryStore.getState()._mergeTrips([convexTrip()]);
    expect(tripIds()).toEqual([]);
    expect(del).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith({ id: "trip_1" });
  });

  it("retries after a failed retry, and never calls twice after success", async () => {
    const del = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    useGroceryStore.setState({ _removedTripIds: ["trip-local"], trips: [] });
    useGroceryStore.getState()._setConvexMutations(mutations(del));
    useGroceryStore.getState()._mergeTrips([convexTrip()]);
    await Promise.resolve();
    await Promise.resolve();
    useGroceryStore.getState()._mergeTrips([convexTrip()]);
    useGroceryStore.getState()._mergeTrips([convexTrip()]);
    expect(del).toHaveBeenCalledTimes(2);
  });

  it("does not call Convex twice when deleteTrip succeeded and sync repeats", () => {
    const del = vi.fn(() => Promise.resolve());
    useGroceryStore.getState()._setConvexMutations(mutations(del));
    useGroceryStore.getState().deleteTrip("trip-local");
    useGroceryStore.getState()._mergeTrips([convexTrip()]);
    useGroceryStore.getState()._mergeTrips([convexTrip()]);
    expect(del).toHaveBeenCalledTimes(1);
    expect(tripIds()).toEqual([]);
  });

  it("keeps at most 200 removed trip ids", () => {
    for (let i = 0; i < 250; i++) {
      useGroceryStore.setState({ trips: [{ localId: `t${i}`, name: "x", createdAt: 1, status: "planning" }] });
      useGroceryStore.getState().deleteTrip(`t${i}`);
    }
    expect(useGroceryStore.getState()._removedTripIds).toHaveLength(200);
  });
});
