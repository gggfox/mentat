import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { Id } from "../../convex/_generated/dataModel";
import { mutationFailed } from "@/lib/notice";
import { generateId } from "@/utils/generateId";

export type PricingType = "unit" | "weight";
export type TripStatus = "planning" | "completed";

export interface GroceryItem {
  _id?: Id<"items">;
  localId: string;
  name: string;
  emoji?: string;
  category?: string;
  pricingType: PricingType;
  unit: string;
}

export interface Trip {
  _id?: Id<"trips">;
  localId: string;
  name: string;
  createdAt: number;
  status: TripStatus;
}

export interface TripItem {
  _id?: Id<"tripItems">;
  localId: string;
  tripId: string;
  itemId: string;
  quantity: number;
  price?: number;
  checked: boolean;
}

type MutationFn = (args: any) => Promise<any>;

export interface ConvexMutations {
  createItem: MutationFn | null;
  updateItem: MutationFn | null;
  createTrip: MutationFn | null;
  updateTripStatus: MutationFn | null;
  deleteTrip: MutationFn | null;
  addTripItem: MutationFn | null;
  updatePrice: MutationFn | null;
  updateQuantity: MutationFn | null;
  toggleChecked: MutationFn | null;
  removeTripItem: MutationFn | null;
}

const NULL_CONVEX: ConvexMutations = {
  createItem: null,
  updateItem: null,
  createTrip: null,
  updateTripStatus: null,
  deleteTrip: null,
  addTripItem: null,
  updatePrice: null,
  updateQuantity: null,
  toggleChecked: null,
  removeTripItem: null,
};

interface GroceryState {
  items: GroceryItem[];
  trips: Trip[];
  tripItems: TripItem[];
  isHydrated: boolean;

  _convex: ConvexMutations;
  _setConvexMutations: (mutations: ConvexMutations) => void;

  _syncingIds: Set<string>;
  _markSyncing: (localId: string) => void;
  _unmarkSyncing: (localId: string) => void;

  _removedTripItemIds: string[];
  _removedTripIds: string[];

  _mergeItems: (convexItems: any[]) => void;
  _mergeTrips: (convexTrips: any[]) => void;
  _mergeTripItems: (convexTripItems: any[]) => void;

  createItem: (input: Omit<GroceryItem, "localId">) => GroceryItem;
  updateItem: (
    localId: string,
    fields: {
      name?: string;
      emoji?: string;
      pricingType?: PricingType;
      unit?: string;
    },
  ) => void;
  searchItems: (query: string) => GroceryItem[];

  createTrip: (name: string) => Trip;
  updateTripStatus: (localId: string, status: TripStatus) => void;
  deleteTrip: (localId: string) => void;
  getTrip: (localId: string) => Trip | undefined;

  getTripItems: (tripLocalId: string) => (TripItem & { item?: GroceryItem })[];
  addTripItem: (tripLocalId: string, itemLocalId: string, quantity: number) => TripItem;
  updateTripItemPrice: (localId: string, price: number) => void;
  updateTripItemQuantity: (localId: string, quantity: number) => void;
  toggleTripItemChecked: (localId: string) => void;
  removeTripItem: (localId: string) => void;

  getLastPrice: (itemLocalId: string) => number | undefined;
}

function arraysMatch<T extends Record<string, any>>(prev: T[], next: T[], keys: (keyof T)[]): boolean {
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i++) {
    for (const k of keys) {
      if (prev[i][k] !== next[i][k]) return false;
    }
  }
  return true;
}

const ITEM_KEYS: (keyof GroceryItem)[] = ["_id", "localId", "name", "emoji", "category", "pricingType", "unit"];
const TRIP_KEYS: (keyof Trip)[] = ["_id", "localId", "name", "createdAt", "status"];
const TRIP_ITEM_KEYS: (keyof TripItem)[] = ["_id", "localId", "tripId", "itemId", "quantity", "price", "checked"];

const MAX_REMOVED_TRIP_ITEM_IDS = 200;
const MAX_REMOVED_TRIP_IDS = 200;

export const useGroceryStore = create<GroceryState>()(
  persist(
    (set, get) => ({
      items: [],
      trips: [],
      tripItems: [],
      isHydrated: false,

      _convex: NULL_CONVEX,
      _setConvexMutations: (mutations) => set({ _convex: mutations }),

      _syncingIds: new Set<string>(),
      _markSyncing: (localId) => {
        const next = new Set(get()._syncingIds);
        next.add(localId);
        set({ _syncingIds: next });
      },
      _unmarkSyncing: (localId) => {
        const next = new Set(get()._syncingIds);
        next.delete(localId);
        set({ _syncingIds: next });
      },

      _removedTripItemIds: [],
      _removedTripIds: [],

      _mergeItems: (convexItems) => {
        set((s) => {
          const convexIds = new Set(convexItems.map((ci: { _id: string }) => ci._id));
          const merged: GroceryItem[] = s.items.filter((i) => !i._id || convexIds.has(i._id));
          for (const ci of convexItems) {
            const idx = merged.findIndex((i) => i.localId === ci.localId || i._id === ci._id);
            const mapped: GroceryItem = {
              _id: ci._id,
              localId: ci.localId ?? ci._id,
              name: ci.name,
              emoji: ci.emoji ?? undefined,
              category: ci.category ?? undefined,
              pricingType: ci.pricingType,
              unit: ci.unit,
            };
            if (idx >= 0) {
              merged[idx] = mapped;
            } else {
              merged.push(mapped);
            }
          }
          if (arraysMatch(s.items, merged, ITEM_KEYS)) return s;
          return { items: merged };
        });
      },

      _mergeTrips: (allConvexTrips) => {
        const { _removedTripIds, _convex, _syncingIds, _markSyncing } = get();
        const removed = new Set(_removedTripIds);
        const convexTrips = allConvexTrips.filter((ct) => !removed.has(ct.localId ?? ct._id));
        for (const ct of allConvexTrips) {
          const key = `delete-trip:${ct.localId ?? ct._id}`;
          if (!removed.has(ct.localId ?? ct._id) || _syncingIds.has(key)) continue;
          _markSyncing(key);
          _convex.deleteTrip?.({ id: ct._id })?.catch((err: unknown) => {
            get()._unmarkSyncing(key);
            mutationFailed("delete the trip")(err);
          });
        }
        set((s) => {
          const convexIds = new Set(convexTrips.map((ct: { _id: string }) => ct._id));
          const merged: Trip[] = s.trips.filter((t) => !t._id || convexIds.has(t._id));
          for (const ct of convexTrips) {
            const idx = merged.findIndex((t) => t.localId === ct.localId || t._id === ct._id);
            const mapped: Trip = {
              _id: ct._id,
              localId: ct.localId ?? ct._id,
              name: ct.name,
              createdAt: ct.createdAt,
              status: ct.status,
            };
            if (idx >= 0) {
              merged[idx] = mapped;
            } else {
              merged.push(mapped);
            }
          }
          if (arraysMatch(s.trips, merged, TRIP_KEYS)) return s;
          return { trips: merged };
        });
      },

      _mergeTripItems: (allConvexTripItems) => {
        const { _removedTripItemIds, _convex, _syncingIds, _markSyncing } = get();
        const removed = new Set(_removedTripItemIds);
        const convexTripItems = allConvexTripItems.filter((cti) => !removed.has(cti.localId));
        for (const cti of allConvexTripItems) {
          const key = `remove:${cti.localId}`;
          if (!removed.has(cti.localId) || _syncingIds.has(key)) continue;
          _markSyncing(key);
          _convex.removeTripItem?.({ id: cti._id })?.catch((err: unknown) => {
            get()._unmarkSyncing(key);
            mutationFailed("remove the trip item")(err);
          });
        }
        set((s) => {
          const convexIds = new Set(convexTripItems.map((cti: { _id: string }) => cti._id));
          const merged: TripItem[] = s.tripItems.filter((ti) => !ti._id || convexIds.has(ti._id));
          for (const cti of convexTripItems) {
            const tripLocalId = cti.tripLocalId ?? undefined;
            const itemLocalId = cti.itemLocalId ?? undefined;
            if (!tripLocalId || !itemLocalId) continue;

            const idx = merged.findIndex((ti) => ti.localId === cti.localId || ti._id === cti._id);
            const mapped: TripItem = {
              _id: cti._id,
              localId: cti.localId ?? cti._id,
              tripId: tripLocalId,
              itemId: itemLocalId,
              quantity: cti.quantity,
              price: cti.price ?? undefined,
              checked: cti.checked,
            };
            if (idx >= 0) {
              merged[idx] = mapped;
            } else {
              merged.push(mapped);
            }
          }
          if (arraysMatch(s.tripItems, merged, TRIP_ITEM_KEYS)) return s;
          return { tripItems: merged };
        });
      },

      createItem: (input) => {
        const newItem: GroceryItem = { ...input, localId: generateId() };
        set((s) => ({ items: [...s.items, newItem] }));
        get()
          ._convex.createItem?.({
            name: newItem.name,
            emoji: newItem.emoji,
            category: newItem.category,
            pricingType: newItem.pricingType,
            unit: newItem.unit,
            localId: newItem.localId,
          })
          ?.catch(mutationFailed("save the item"));
        return newItem;
      },

      updateItem: (localId, fields) => {
        set((s) => ({
          items: s.items.map((i) => (i.localId === localId ? { ...i, ...fields } : i)),
        }));
        const item = get().items.find((i) => i.localId === localId);
        if (item?._id) {
          get()
            ._convex.updateItem?.({ id: item._id, ...fields })
            ?.catch(mutationFailed("update the item"));
        }
      },

      searchItems: (query) => {
        const { items } = get();
        if (!query.trim()) return items;
        const lower = query.toLowerCase();
        return items.filter((i) => i.name.toLowerCase().includes(lower) || i.category?.toLowerCase().includes(lower));
      },

      createTrip: (name) => {
        const newTrip: Trip = {
          localId: generateId(),
          name,
          createdAt: Date.now(),
          status: "planning",
        };
        set((s) => ({ trips: [...s.trips, newTrip] }));
        get()
          ._convex.createTrip?.({
            name: newTrip.name,
            createdAt: newTrip.createdAt,
            status: newTrip.status,
            localId: newTrip.localId,
          })
          ?.catch(mutationFailed("save the trip"));
        return newTrip;
      },

      updateTripStatus: (localId, status) => {
        set((s) => ({
          trips: s.trips.map((t) => (t.localId === localId ? { ...t, status } : t)),
        }));
        const trip = get().trips.find((t) => t.localId === localId);
        if (trip?._id) {
          get()._convex.updateTripStatus?.({ id: trip._id, status })?.catch(mutationFailed("update the trip"));
        }
      },

      deleteTrip: (localId) => {
        const trip = get().trips.find((t) => t.localId === localId);
        set((s) => ({
          trips: s.trips.filter((t) => t.localId !== localId),
          tripItems: s.tripItems.filter((ti) => ti.tripId !== localId),
          _removedTripIds: [...s._removedTripIds, localId].slice(-MAX_REMOVED_TRIP_IDS),
        }));
        if (trip?._id) {
          const key = `delete-trip:${localId}`;
          get()._markSyncing(key);
          get()
            ._convex.deleteTrip?.({ id: trip._id })
            ?.catch((err: unknown) => {
              get()._unmarkSyncing(key);
              mutationFailed("delete the trip")(err);
            });
        }
      },

      getTrip: (localId) => {
        return get().trips.find((t) => t.localId === localId);
      },

      getTripItems: (tripLocalId) => {
        const { tripItems, items } = get();
        return tripItems
          .filter((ti) => ti.tripId === tripLocalId)
          .map((ti) => ({
            ...ti,
            item: items.find((i) => i.localId === ti.itemId),
          }));
      },

      addTripItem: (tripLocalId, itemLocalId, quantity) => {
        const newTripItem: TripItem = {
          localId: generateId(),
          tripId: tripLocalId,
          itemId: itemLocalId,
          quantity,
          checked: false,
        };
        set((s) => ({ tripItems: [...s.tripItems, newTripItem] }));

        const { trips, items, _convex } = get();
        const tripRecord = trips.find((t) => t.localId === tripLocalId);
        const itemRecord = items.find((i) => i.localId === itemLocalId);
        if (tripRecord?._id && itemRecord?._id) {
          _convex
            .addTripItem?.({
              tripId: tripRecord._id,
              itemId: itemRecord._id,
              quantity,
              localId: newTripItem.localId,
            })
            ?.catch(mutationFailed("add the trip item"));
        }
        return newTripItem;
      },

      updateTripItemPrice: (localId, price) => {
        set((s) => ({
          tripItems: s.tripItems.map((ti) => (ti.localId === localId ? { ...ti, price } : ti)),
        }));
        const ti = get().tripItems.find((t) => t.localId === localId);
        if (ti?._id) {
          get()._convex.updatePrice?.({ id: ti._id, price })?.catch(mutationFailed("save the price"));
        }
      },

      updateTripItemQuantity: (localId, quantity) => {
        set((s) => ({
          tripItems: s.tripItems.map((ti) => (ti.localId === localId ? { ...ti, quantity } : ti)),
        }));
        const ti = get().tripItems.find((t) => t.localId === localId);
        if (ti?._id) {
          get()._convex.updateQuantity?.({ id: ti._id, quantity })?.catch(mutationFailed("save the quantity"));
        }
      },

      toggleTripItemChecked: (localId) => {
        set((s) => ({
          tripItems: s.tripItems.map((ti) => (ti.localId === localId ? { ...ti, checked: !ti.checked } : ti)),
        }));
        const ti = get().tripItems.find((t) => t.localId === localId);
        if (ti?._id) {
          get()._convex.toggleChecked?.({ id: ti._id })?.catch(mutationFailed("update the trip item"));
        }
      },

      removeTripItem: (localId) => {
        const ti = get().tripItems.find((t) => t.localId === localId);
        set((s) => ({
          tripItems: s.tripItems.filter((t) => t.localId !== localId),
          _removedTripItemIds: [...s._removedTripItemIds, localId].slice(-MAX_REMOVED_TRIP_ITEM_IDS),
        }));
        if (ti?._id) {
          get()._markSyncing(`remove:${localId}`);
          get()
            ._convex.removeTripItem?.({ id: ti._id })
            ?.catch((err: unknown) => {
              get()._unmarkSyncing(`remove:${localId}`);
              mutationFailed("remove the trip item")(err);
            });
        }
      },

      getLastPrice: (itemLocalId) => {
        const { tripItems, trips } = get();
        const matching = tripItems
          .filter((ti) => ti.itemId === itemLocalId && ti.price !== undefined)
          .sort((a, b) => {
            const tripA = trips.find((t) => t.localId === a.tripId);
            const tripB = trips.find((t) => t.localId === b.tripId);
            return (tripB?.createdAt ?? 0) - (tripA?.createdAt ?? 0);
          });
        return matching.length > 0 ? matching[0].price : undefined;
      },
    }),
    {
      name: "grocery-store",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        items: state.items,
        trips: state.trips,
        tripItems: state.tripItems,
        _removedTripItemIds: state._removedTripItemIds,
        _removedTripIds: state._removedTripIds,
      }),
      onRehydrateStorage: () => () => {
        useGroceryStore.setState({ isHydrated: true });
      },
      skipHydration: true,
    },
  ),
);
