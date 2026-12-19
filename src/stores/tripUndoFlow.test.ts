import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createUndoQueue, UNDO_MS, type UndoQueue } from "@/components/ui/undoQueue";
import { useGroceryStore } from "./groceryStore";

vi.hoisted(() => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});

const convexRow = () => ({
  _id: "ti_1",
  localId: "ti-local",
  tripLocalId: "trip-local",
  itemLocalId: "item-local",
  quantity: 1,
  checked: false,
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

let queue: UndoQueue<string>;
let pending: readonly { key: string; label: string }[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", { setTimeout, clearTimeout });
  vi.spyOn(console, "error").mockImplementation(() => {});
  useGroceryStore.setState({
    items: [],
    trips: [],
    tripItems: [],
    _removedTripItemIds: [],
    _syncingIds: new Set<string>(),
  });
  useGroceryStore.getState()._mergeTripItems([convexRow()]);
  pending = [];
  queue = createUndoQueue<string>({
    setTimer: (callback, ms) => window.setTimeout(callback, ms),
    clearTimer: (id) => window.clearTimeout(id),
    commit: (key) => useGroceryStore.getState().removeTripItem(key),
    onChange: (next) => {
      pending = next;
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const storeIds = () => useGroceryStore.getState().tripItems.map((t) => t.localId);

describe("trip item remove with Undo and the real store", () => {
  it("keeps the item and calls Convex nothing while the Undo window is open, even after a sync", () => {
    const remove = vi.fn(() => Promise.resolve());
    useGroceryStore.getState()._setConvexMutations(mutations(remove));

    queue.remove("ti-local", "Lemons");
    useGroceryStore.getState()._mergeTripItems([convexRow()]);
    vi.advanceTimersByTime(UNDO_MS - 1);

    expect(pending).toEqual([{ key: "ti-local", label: "Lemons" }]);
    expect(storeIds()).toEqual(["ti-local"]);
    expect(remove).not.toHaveBeenCalled();
  });

  it("Undo inside the window removes nothing, now or later", () => {
    const remove = vi.fn(() => Promise.resolve());
    useGroceryStore.getState()._setConvexMutations(mutations(remove));

    queue.remove("ti-local", "Lemons");
    vi.advanceTimersByTime(2000);
    queue.undo("ti-local");
    vi.advanceTimersByTime(UNDO_MS * 2);
    useGroceryStore.getState()._mergeTripItems([convexRow()]);

    expect(pending).toEqual([]);
    expect(storeIds()).toEqual(["ti-local"]);
    expect(remove).not.toHaveBeenCalled();
    expect(useGroceryStore.getState()._removedTripItemIds).toEqual([]);
  });

  it("removes once when the window ends, and a later sync does not bring it back or remove it again", () => {
    const remove = vi.fn(() => Promise.resolve());
    useGroceryStore.getState()._setConvexMutations(mutations(remove));

    queue.remove("ti-local", "Lemons");
    queue.remove("ti-local", "Lemons");
    vi.advanceTimersByTime(UNDO_MS + 1);
    useGroceryStore.getState()._mergeTripItems([convexRow()]);
    vi.advanceTimersByTime(UNDO_MS * 2);

    expect(storeIds()).toEqual([]);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith({ id: "ti_1" });
  });

  it("flush on leaving the screen or closing the app removes once, and the old timer does not repeat it", () => {
    const remove = vi.fn(() => Promise.resolve());
    useGroceryStore.getState()._setConvexMutations(mutations(remove));

    queue.remove("ti-local", "Lemons");
    queue.flush();
    queue.flush();
    vi.advanceTimersByTime(UNDO_MS * 2);

    expect(storeIds()).toEqual([]);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("Undo after the removal has no effect", () => {
    const remove = vi.fn(() => Promise.resolve());
    useGroceryStore.getState()._setConvexMutations(mutations(remove));

    queue.remove("ti-local", "Lemons");
    vi.advanceTimersByTime(UNDO_MS + 1);
    queue.undo("ti-local");

    expect(storeIds()).toEqual([]);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("offline: the removal stays in the store and Convex gets it again on the next sync", async () => {
    const remove = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    useGroceryStore.getState()._setConvexMutations(mutations(remove));

    queue.remove("ti-local", "Lemons");
    vi.advanceTimersByTime(UNDO_MS + 1);
    await vi.advanceTimersByTimeAsync(0);
    expect(storeIds()).toEqual([]);
    expect(useGroceryStore.getState()._removedTripItemIds).toEqual(["ti-local"]);

    useGroceryStore.getState()._mergeTripItems([convexRow()]);
    expect(storeIds()).toEqual([]);
    expect(remove).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(0);
    useGroceryStore.getState()._mergeTripItems([convexRow()]);
    expect(remove).toHaveBeenCalledTimes(2);
  });
});
