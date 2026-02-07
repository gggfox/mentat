import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Id } from "@/convex/_generated/dataModel";
import { generateId } from "@/utils/generateId";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type PricingType = "unit" | "weight";
export type TripStatus = "planning" | "shopping" | "completed";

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
  tripId: string; // localId of the trip
  itemId: string; // localId of the item
  quantity: number;
  price?: number;
  checked: boolean;
}

// ---------------------------------------------------------------------------
// Convex mutation slot
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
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

// ---------------------------------------------------------------------------
// Store interface
// ---------------------------------------------------------------------------

interface GroceryState {
  // State
  items: GroceryItem[];
  trips: Trip[];
  tripItems: TripItem[];
  isHydrated: boolean;

  // Internal: Convex mutation references (injected by sync hook)
  _convex: ConvexMutations;
  _setConvexMutations: (mutations: ConvexMutations) => void;

  // Merge actions (called by sync hook)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  _mergeItems: (convexItems: any[]) => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  _mergeTrips: (convexTrips: any[]) => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  _mergeTripItems: (convexTripItems: any[]) => void;

  // Item actions
  createItem: (input: Omit<GroceryItem, "localId">) => GroceryItem;
  updateItem: (
    localId: string,
    fields: { name?: string; emoji?: string }
  ) => void;
  searchItems: (query: string) => GroceryItem[];

  // Trip actions
  createTrip: (name: string) => Trip;
  updateTripStatus: (localId: string, status: TripStatus) => void;
  deleteTrip: (localId: string) => void;
  getTrip: (localId: string) => Trip | undefined;

  // Trip Item actions
  getTripItems: (tripLocalId: string) => (TripItem & { item?: GroceryItem })[];
  addTripItem: (
    tripLocalId: string,
    itemLocalId: string,
    quantity: number
  ) => TripItem;
  updateTripItemPrice: (localId: string, price: number) => void;
  updateTripItemQuantity: (localId: string, quantity: number) => void;
  toggleTripItemChecked: (localId: string) => void;
  removeTripItem: (localId: string) => void;

  // Price history
  getLastPrice: (itemLocalId: string) => number | undefined;
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const useGroceryStore = create<GroceryState>()(
  persist(
    (set, get) => ({
      // ----- State -----
      items: [],
      trips: [],
      tripItems: [],
      isHydrated: false,

      // ----- Convex slot -----
      _convex: NULL_CONVEX,
      _setConvexMutations: (mutations) => set({ _convex: mutations }),

      // ----- Merge actions (called by sync hook) -----
      _mergeItems: (convexItems) => {
        set((s) => {
          const merged = [...s.items];
          for (const ci of convexItems) {
            const idx = merged.findIndex(
              (i) => i.localId === ci.localId || i._id === ci._id
            );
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
          return { items: merged };
        });
      },

      _mergeTrips: (convexTrips) => {
        set((s) => {
          const merged = [...s.trips];
          for (const ct of convexTrips) {
            const idx = merged.findIndex(
              (t) => t.localId === ct.localId || t._id === ct._id
            );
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
          return { trips: merged };
        });
      },

      _mergeTripItems: (convexTripItems) => {
        set((s) => {
          const merged = [...s.tripItems];
          for (const cti of convexTripItems) {
            const tripLocalId = cti.tripLocalId ?? undefined;
            const itemLocalId = cti.itemLocalId ?? undefined;
            if (!tripLocalId || !itemLocalId) continue;

            const idx = merged.findIndex(
              (ti) => ti.localId === cti.localId || ti._id === cti._id
            );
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
          return { tripItems: merged };
        });
      },

      // ----- Item actions -----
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
          ?.catch(console.error);
        return newItem;
      },

      updateItem: (localId, fields) => {
        set((s) => ({
          items: s.items.map((i) =>
            i.localId === localId ? { ...i, ...fields } : i
          ),
        }));
        const item = get().items.find((i) => i.localId === localId);
        if (item?._id) {
          get()
            ._convex.updateItem?.({ id: item._id, ...fields })
            ?.catch(console.error);
        }
      },

      searchItems: (query) => {
        const { items } = get();
        if (!query.trim()) return items;
        const lower = query.toLowerCase();
        return items.filter(
          (i) =>
            i.name.toLowerCase().includes(lower) ||
            i.category?.toLowerCase().includes(lower)
        );
      },

      // ----- Trip actions -----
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
          ?.catch(console.error);
        return newTrip;
      },

      updateTripStatus: (localId, status) => {
        set((s) => ({
          trips: s.trips.map((t) =>
            t.localId === localId ? { ...t, status } : t
          ),
        }));
        const trip = get().trips.find((t) => t.localId === localId);
        if (trip?._id) {
          get()
            ._convex.updateTripStatus?.({ id: trip._id, status })
            ?.catch(console.error);
        }
      },

      deleteTrip: (localId) => {
        const trip = get().trips.find((t) => t.localId === localId);
        set((s) => ({
          trips: s.trips.filter((t) => t.localId !== localId),
          tripItems: s.tripItems.filter((ti) => ti.tripId !== localId),
        }));
        if (trip?._id) {
          get()._convex.deleteTrip?.({ id: trip._id })?.catch(console.error);
        }
      },

      getTrip: (localId) => {
        return get().trips.find((t) => t.localId === localId);
      },

      // ----- Trip Item actions -----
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
            ?.catch(console.error);
        }
        return newTripItem;
      },

      updateTripItemPrice: (localId, price) => {
        set((s) => ({
          tripItems: s.tripItems.map((ti) =>
            ti.localId === localId ? { ...ti, price } : ti
          ),
        }));
        const ti = get().tripItems.find((t) => t.localId === localId);
        if (ti?._id) {
          get()
            ._convex.updatePrice?.({ id: ti._id, price })
            ?.catch(console.error);
        }
      },

      updateTripItemQuantity: (localId, quantity) => {
        set((s) => ({
          tripItems: s.tripItems.map((ti) =>
            ti.localId === localId ? { ...ti, quantity } : ti
          ),
        }));
        const ti = get().tripItems.find((t) => t.localId === localId);
        if (ti?._id) {
          get()
            ._convex.updateQuantity?.({ id: ti._id, quantity })
            ?.catch(console.error);
        }
      },

      toggleTripItemChecked: (localId) => {
        set((s) => ({
          tripItems: s.tripItems.map((ti) =>
            ti.localId === localId ? { ...ti, checked: !ti.checked } : ti
          ),
        }));
        const ti = get().tripItems.find((t) => t.localId === localId);
        if (ti?._id) {
          get()._convex.toggleChecked?.({ id: ti._id })?.catch(console.error);
        }
      },

      removeTripItem: (localId) => {
        const ti = get().tripItems.find((t) => t.localId === localId);
        set((s) => ({
          tripItems: s.tripItems.filter((t) => t.localId !== localId),
        }));
        if (ti?._id) {
          get()._convex.removeTripItem?.({ id: ti._id })?.catch(console.error);
        }
      },

      // ----- Price history -----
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
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        items: state.items,
        trips: state.trips,
        tripItems: state.tripItems,
      }),
      onRehydrateStorage: () => () => {
        useGroceryStore.setState({ isHydrated: true });
      },
    }
  )
);
