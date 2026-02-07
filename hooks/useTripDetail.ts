import { useState, useMemo } from "react";
import { Alert } from "react-native";
import { useShallow } from "zustand/react/shallow";
import {
  useGroceryStore,
  type TripStatus,
  type GroceryItem,
  type PricingType,
} from "@/stores/groceryStore";

// ---------------------------------------------------------------------------
// Hook – all state & logic for the Trip Detail screen
// ---------------------------------------------------------------------------

export function useTripDetail(tripId: string) {
  const {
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
      trips: s.trips, // subscribed for reactivity (getTrip reads it)
      tripItems: s.tripItems, // subscribed for reactivity (getTripItems reads it)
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
    }))
  );

  const trip = getTrip(tripId);
  const tripItems = getTripItems(tripId);

  // ---- Modal visibility --------------------------------------------------
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingItem, setEditingItem] = useState<GroceryItem | null>(null);

  // ---- Inline price editing ----------------------------------------------
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceValue, setEditingPriceValue] = useState("");

  // ---- Computed values ---------------------------------------------------
  const runningTotal = useMemo(
    () =>
      tripItems.reduce((sum, ti) => {
        if (ti.price !== undefined) return sum + ti.quantity * ti.price;
        return sum;
      }, 0),
    [tripItems]
  );

  const checkedCount = tripItems.filter((ti) => ti.checked).length;

  // ---- Handlers ----------------------------------------------------------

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

  const handlePriceSave = (localId: string) => {
    const price = Number.parseFloat(editingPriceValue);
    if (!Number.isNaN(price) && price >= 0) {
      updateTripItemPrice(localId, price);
    }
    setEditingPriceId(null);
    setEditingPriceValue("");
  };

  const handleRemoveItem = (localId: string, name: string) => {
    Alert.alert("Remove Item", `Remove "${name}" from this trip?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => removeTripItem(localId),
      },
    ]);
  };

  const handleQuantityChange = (localId: string, newQuantity: number) => {
    updateTripItemQuantity(localId, Math.round(newQuantity * 10) / 10);
  };

  const handleEditSave = (
    localId: string,
    updates: { name: string; emoji?: string }
  ) => {
    updateItem(localId, updates);
    setEditingItem(null);
  };

  return {
    trip,
    tripItems,

    // Modal state
    showAddModal,
    setShowAddModal,
    editingItem,
    setEditingItem,

    // Price editing
    editingPriceId,
    editingPriceValue,
    setEditingPriceId,
    setEditingPriceValue,

    // Computed
    runningTotal,
    checkedCount,

    // Store getters
    getLastPrice,

    // Handlers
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
