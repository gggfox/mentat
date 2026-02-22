import { useMemo } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ShoppingBag } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { useTripDetail } from "@/hooks/useTripDetail";
import { AuthGuard } from "@/components/AuthGuard";
import { ScreenHeader } from "@/components/ScreenHeader";
import { EmptyState } from "@/components/EmptyState";
import { StatusStepper } from "@/components/trip/StatusStepper";
import { TripItemCard } from "@/components/trip/TripItemCard";
import { TripBottomBar } from "@/components/trip/TripBottomBar";
import { AddItemModal } from "@/components/trip/AddItemModal";
import { EditItemModal } from "@/components/trip/EditItemModal";

export const Route = createFileRoute("/trip/$id")({
  component: TripDetailScreen,
});

function TripDetailScreen() {
  const { id } = Route.useParams();
  const { colors } = useTheme();
  const navigate = useNavigate();

  const {
    trip,
    tripItems,
    showAddModal,
    setShowAddModal,
    editingContext,
    setEditingContext,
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

  if (!trip) {
    return (
      <AuthGuard>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            height: "100%",
            background: colors.background,
          }}
        >
          <p style={{ fontSize: 18, color: colors.textSecondary }}>
            Trip not found
          </p>
          <button
            onClick={() => navigate({ to: "/" })}
            style={{
              marginTop: 16,
              fontSize: 16,
              color: colors.accent,
              fontWeight: 600,
            }}
          >
            Go Back
          </button>
        </div>
      </AuthGuard>
    );
  }

  return (
    <AuthGuard>
      <div className="screen">
        <ScreenHeader
          title={trip.name}
          left={
            <button
              onClick={() => navigate({ to: "/" })}
              style={{ display: "flex", padding: 4 }}
            >
              <ArrowLeft size={24} color={colors.text} />
            </button>
          }
        >
          <StatusStepper
            currentStatus={trip.status}
            onStatusChange={handleStatusChange}
          />
        </ScreenHeader>

        <div
          className="scroll-area"
          style={{ padding: 16, paddingBottom: 160 }}
        >
          {tripItems.length === 0 ? (
            <EmptyState
              icon={ShoppingBag}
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
                onEditItem={(item) =>
                  setEditingContext({
                    item,
                    tripItemLocalId: ti.localId,
                    quantity: ti.quantity,
                  })
                }
              />
            ))
          )}
        </div>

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
          editing={editingContext}
          onDismiss={() => setEditingContext(null)}
          onSave={handleEditSave}
        />
      </div>
    </AuthGuard>
  );
}
