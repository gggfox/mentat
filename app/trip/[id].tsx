import { useMemo } from "react";
import { Text, View, Pressable, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTheme } from "@/context/ThemeContext";
import { useTripDetail } from "@/hooks/useTripDetail";
import { ScreenHeader } from "@/components/ScreenHeader";
import { EmptyState } from "@/components/EmptyState";
import { StatusStepper } from "@/components/trip/StatusStepper";
import { TripItemCard } from "@/components/trip/TripItemCard";
import { TripBottomBar } from "@/components/trip/TripBottomBar";
import { AddItemModal } from "@/components/trip/AddItemModal";
import { EditItemModal } from "@/components/trip/EditItemModal";

// ---------------------------------------------------------------------------
// Trip Detail Screen
// ---------------------------------------------------------------------------

export default function TripDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const router = useRouter();

  const {
    trip,
    tripItems,
    showAddModal,
    setShowAddModal,
    editingItem,
    setEditingItem,
    editingPriceId,
    editingPriceValue,
    setEditingPriceId,
    setEditingPriceValue,
    runningTotal,
    checkedCount,
    getLastPrice,
    handleStatusChange,
    handleAddExistingItem,
    handleCreateAndAddItem,
    handlePriceSave,
    handleRemoveItem,
    handleQuantityChange,
    handleEditSave,
    toggleTripItemChecked,
  } = useTripDetail(id);

  const existingItemIds = useMemo(
    () => new Set(tripItems.map((ti) => ti.itemId)),
    [tripItems]
  );

  // ---- Trip not found ----------------------------------------------------
  if (!trip) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Text style={{ fontSize: 18, color: colors.textSecondary }}>
          Trip not found
        </Text>
        <Pressable onPress={() => router.back()} style={{ marginTop: 16 }}>
          <Text
            style={{ fontSize: 16, color: colors.accent, fontWeight: "600" }}
          >
            Go Back
          </Text>
        </Pressable>
      </View>
    );
  }

  // ---- Main render -------------------------------------------------------
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title={trip.name}
        left={
          <Pressable onPress={() => router.back()} hitSlop={12}>
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </Pressable>
        }
      >
        <StatusStepper
          currentStatus={trip.status}
          onStatusChange={handleStatusChange}
        />
      </ScreenHeader>

      {/* Item list */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 160 }}
        keyboardShouldPersistTaps="handled"
      >
        {tripItems.length === 0 ? (
          <EmptyState
            icon="bag-add-outline"
            title="No items yet"
            subtitle="Add items to your grocery list"
            iconSize={64}
          />
        ) : (
          tripItems.map((ti) => (
            <TripItemCard
              key={ti.localId}
              tripItem={ti}
              tripStatus={trip.status}
              lastPrice={ti.item ? getLastPrice(ti.item.localId) : undefined}
              editingPriceId={editingPriceId}
              editingPriceValue={editingPriceValue}
              onEditPriceStart={(localId, currentPrice) => {
                setEditingPriceId(localId);
                setEditingPriceValue(
                  currentPrice !== undefined ? currentPrice.toString() : ""
                );
              }}
              onEditPriceChange={setEditingPriceValue}
              onPriceSave={handlePriceSave}
              onToggleChecked={toggleTripItemChecked}
              onQuantityChange={handleQuantityChange}
              onRemove={handleRemoveItem}
              onEditItem={(item) => setEditingItem(item)}
            />
          ))
        )}
      </ScrollView>

      <TripBottomBar
        itemCount={tripItems.length}
        checkedCount={checkedCount}
        total={runningTotal}
        tripStatus={trip.status}
        onAddPress={() => setShowAddModal(true)}
      />

      <AddItemModal
        visible={showAddModal}
        onDismiss={() => setShowAddModal(false)}
        existingItemIds={existingItemIds}
        onAddExistingItem={handleAddExistingItem}
        onCreateAndAddItem={handleCreateAndAddItem}
      />

      <EditItemModal
        item={editingItem}
        onDismiss={() => setEditingItem(null)}
        onSave={handleEditSave}
      />
    </View>
  );
}
