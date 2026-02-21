import { useEffect } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useGroceryStore } from "@/stores/groceryStore";
import { authClient } from "@/lib/auth-client";

export function useGrocerySync() {
  const isHydrated = useGroceryStore((s) => s.isHydrated);
  const { data: session } = authClient.useSession();

  const convexItems = useQuery(api.items.getAll, session ? undefined : "skip");
  const convexTrips = useQuery(api.trips.getAll, session ? undefined : "skip");
  const convexTripItems = useQuery(
    api.tripItems.getAll,
    session ? undefined : "skip"
  );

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
}
