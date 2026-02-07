import { useEffect } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useGroceryStore } from "@/stores/groceryStore";

/**
 * Bridges Convex real-time queries and mutations into the Zustand grocery store.
 * Must be mounted once inside the ConvexProvider tree.
 */
export function useGrocerySync() {
  const isHydrated = useGroceryStore((s) => s.isHydrated);

  // ---------------------------------------------------------------------------
  // Convex queries (undefined when offline / not yet loaded)
  // ---------------------------------------------------------------------------
  const convexItems = useQuery(api.items.getAll);
  const convexTrips = useQuery(api.trips.getAll);
  const convexTripItems = useQuery(api.tripItems.getAll);

  // ---------------------------------------------------------------------------
  // Convex mutations
  // ---------------------------------------------------------------------------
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

  // ---------------------------------------------------------------------------
  // Inject mutation references into the store
  // ---------------------------------------------------------------------------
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

  // ---------------------------------------------------------------------------
  // Merge Convex data into local store
  // ---------------------------------------------------------------------------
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
}
