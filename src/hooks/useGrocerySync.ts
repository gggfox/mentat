import { useEffect, useCallback } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useGroceryStore } from "@/stores/groceryStore";
import type { GroceryItem, Trip, TripItem } from "@/stores/groceryStore";
import { authClient } from "@/lib/auth-client";

export function useGrocerySync() {
  const isHydrated = useGroceryStore((s) => s.isHydrated);
  const { data: session } = authClient.useSession();

  const convexItems = useQuery(api.items.getAll, session ? undefined : "skip");
  const convexTrips = useQuery(api.trips.getAll, session ? undefined : "skip");
  const convexTripItems = useQuery(api.tripItems.getAll, session ? undefined : "skip");

  const createItem = useMutation(api.items.create);
  const updateItem = useMutation(api.items.update);
  const createTrip = useMutation(api.trips.create);
  const updateTripStatus = useMutation(api.trips.updateStatus);
  const deleteTrip = useMutation(api.trips.remove);
  const addTripItem = useMutation(api.tripItems.add);
  const updatePrice = useMutation(api.tripItems.updatePrice);
  const updateQuantity = useMutation(api.tripItems.updateQuantity);
  const toggleChecked = useMutation(api.tripItems.toggleChecked);
  const removeTripItem = useMutation(api.tripItems.remove);

  useEffect(() => {
    useGroceryStore.getState()._setConvexMutations({
      createItem,
      updateItem,
      createTrip,
      updateTripStatus,
      deleteTrip,
      addTripItem,
      updatePrice,
      updateQuantity,
      toggleChecked,
      removeTripItem,
    });
  }, [
    createItem,
    updateItem,
    createTrip,
    updateTripStatus,
    deleteTrip,
    addTripItem,
    updatePrice,
    updateQuantity,
    toggleChecked,
    removeTripItem,
  ]);

  useEffect(() => {
    if (!isHydrated || !convexItems) return;
    useGroceryStore.getState()._mergeItems(convexItems);
  }, [convexItems, isHydrated]);

  useEffect(() => {
    if (!isHydrated || !convexTrips) return;
    useGroceryStore.getState()._mergeTrips(convexTrips);
  }, [convexTrips, isHydrated]);

  useEffect(() => {
    if (!isHydrated || !convexTripItems) return;
    useGroceryStore.getState()._mergeTripItems(convexTripItems);
  }, [convexTripItems, isHydrated]);

  const pushUnsynced = useCallback(() => {
    const state = useGroceryStore.getState();
    const { _convex, _syncingIds, _markSyncing, _unmarkSyncing } = state;

    const unsyncedItems = state.items.filter((i: GroceryItem) => !i._id && !_syncingIds.has(i.localId));
    for (const item of unsyncedItems) {
      _markSyncing(item.localId);
      _convex
        .createItem?.({
          name: item.name,
          emoji: item.emoji,
          category: item.category,
          pricingType: item.pricingType,
          unit: item.unit,
          localId: item.localId,
        })
        ?.catch((err: unknown) => {
          console.error("Failed to push item", item.localId, err);
          _unmarkSyncing(item.localId);
        });
    }

    const unsyncedTrips = state.trips.filter((t: Trip) => !t._id && !_syncingIds.has(t.localId));
    for (const trip of unsyncedTrips) {
      _markSyncing(trip.localId);
      _convex
        .createTrip?.({
          name: trip.name,
          createdAt: trip.createdAt,
          status: trip.status,
          localId: trip.localId,
        })
        ?.catch((err: unknown) => {
          console.error("Failed to push trip", trip.localId, err);
          _unmarkSyncing(trip.localId);
        });
    }

    const unsyncedTripItems = state.tripItems.filter((ti: TripItem) => !ti._id && !_syncingIds.has(ti.localId));
    for (const ti of unsyncedTripItems) {
      const trip = state.trips.find((t: Trip) => t.localId === ti.tripId);
      const item = state.items.find((i: GroceryItem) => i.localId === ti.itemId);
      if (!trip?._id || !item?._id) continue;
      _markSyncing(ti.localId);
      _convex
        .addTripItem?.({
          tripId: trip._id,
          itemId: item._id,
          quantity: ti.quantity,
          price: ti.price,
          localId: ti.localId,
        })
        ?.catch((err: unknown) => {
          console.error("Failed to push tripItem", ti.localId, err);
          _unmarkSyncing(ti.localId);
        });
    }
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a change in the Convex data must push the unsynced rows again.
  useEffect(() => {
    if (!isHydrated || !session) return;
    pushUnsynced();
  }, [convexItems, convexTrips, convexTripItems, isHydrated, session, pushUnsynced]);
}
