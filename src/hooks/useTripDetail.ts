import { useState, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useGroceryStore, type TripStatus, type GroceryItem, type PricingType } from "@/stores/groceryStore";
import type { EditingContext } from "@/components/trip/EditItemModal";
import { useUndoableRemove } from "@/components/ui/useUndoableRemove";
import { computePriceChanges } from "@/utils/priceChange";
import { MAX_PRICE, parseBounded } from "@/utils/bounds";

export function useTripDetail(tripId: string) {
  const {
    trips,
    tripItems: storeTripItems,
    getTrip,
    getTripItems,
    updateTripStatus,
    addTripItem,
    updateTripItemPrice,
    updateTripItemQuantity,
    toggleTripItemChecked,
    removeTripItem,
    updateItem,
    createItem,
    getLastPrice,
  } = useGroceryStore(
    useShallow((s) => ({
      trips: s.trips,
      tripItems: s.tripItems,
      getTrip: s.getTrip,
      getTripItems: s.getTripItems,
      updateTripStatus: s.updateTripStatus,
      addTripItem: s.addTripItem,
      updateTripItemPrice: s.updateTripItemPrice,
      updateTripItemQuantity: s.updateTripItemQuantity,
      toggleTripItemChecked: s.toggleTripItemChecked,
      removeTripItem: s.removeTripItem,
      updateItem: s.updateItem,
      createItem: s.createItem,
      getLastPrice: s.getLastPrice,
    })),
  );

  const trip = getTrip(tripId);
  const allTripItems = getTripItems(tripId);
  const undo = useUndoableRemove<string>(removeTripItem);
  const tripItems = useMemo(
    () => allTripItems.filter((ti) => !undo.isPending(ti.localId)),
    [allTripItems, undo.isPending],
  );

  const prices = useMemo(
    () =>
      trip
        ? computePriceChanges({ trip, trips, tripItems: storeTripItems })
        : { changes: new Map(), summary: { up: 0, down: 0 } },
    [trip, trips, storeTripItems],
  );

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingContext, setEditingContext] = useState<EditingContext | null>(null);

  const runningTotal = useMemo(
    () =>
      tripItems.reduce((sum, ti) => {
        if (ti.price !== undefined) return sum + ti.quantity * ti.price;
        return sum;
      }, 0),
    [tripItems],
  );

  const checkedCount = tripItems.filter((ti) => ti.checked).length;

  const handleStatusChange = (newStatus: TripStatus) => {
    if (trip) updateTripStatus(trip.localId, newStatus);
  };

  const handleAddExistingItem = (item: GroceryItem) => {
    if (!trip) return;
    addTripItem(trip.localId, item.localId, 1);
    setShowAddModal(false);
  };

  const handleCreateAndAddItem = (input: {
    name: string;
    emoji?: string;
    category?: string;
    pricingType: PricingType;
    unit: string;
    quantity: number;
  }) => {
    if (!trip) return;
    const item = createItem({
      name: input.name,
      emoji: input.emoji,
      category: input.category,
      pricingType: input.pricingType,
      unit: input.unit,
    });
    addTripItem(trip.localId, item.localId, input.quantity);
    setShowAddModal(false);
  };

  const handlePriceSave = (localId: string, text: string): boolean => {
    const price = parseBounded(text, MAX_PRICE, true);
    if (price === null) return false;
    updateTripItemPrice(localId, price);
    return true;
  };

  const handleRemoveItem = (localId: string, name: string) => {
    undo.remove(localId, name);
    setEditingContext(null);
  };

  const handleQuantityChange = (localId: string, newQuantity: number) => {
    updateTripItemQuantity(localId, Math.round(newQuantity * 10) / 10);
  };

  const handleEditSave = (
    itemLocalId: string,
    updates: {
      name: string;
      emoji?: string;
      quantity: number;
      pricingType?: PricingType;
      unit?: string;
    },
    tripItemLocalId: string,
  ) => {
    updateItem(itemLocalId, {
      name: updates.name,
      emoji: updates.emoji,
      pricingType: updates.pricingType,
      unit: updates.unit,
    });
    updateTripItemQuantity(tripItemLocalId, Math.round(updates.quantity * 10) / 10);
    setEditingContext(null);
  };

  return {
    trip,
    allTripItems,
    tripItems,
    undo,
    showAddModal,
    setShowAddModal,
    editingContext,
    setEditingContext,
    runningTotal,
    checkedCount,
    getLastPrice,
    prices,
    handleStatusChange,
    handleAddExistingItem,
    handleCreateAndAddItem,
    handlePriceSave,
    handleRemoveItem,
    handleQuantityChange,
    handleEditSave,
    toggleTripItemChecked,
  };
}
