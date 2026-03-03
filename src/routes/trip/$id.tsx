import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle2, ShoppingBag } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { useTripDetail } from "@/hooks/useTripDetail";
import { AuthGuard } from "@/components/AuthGuard";
import { ScreenHeader } from "@/components/ScreenHeader";
import { EmptyState } from "@/components/EmptyState";
import { TripItemCard } from "@/components/trip/TripItemCard";
import { TripBottomBar } from "@/components/trip/TripBottomBar";
import { AddItemModal } from "@/components/trip/AddItemModal";
import { EditItemModal } from "@/components/trip/EditItemModal";

type SortOption = "name-asc" | "name-desc" | "price-asc" | "price-desc";

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "name-asc", label: "A–Z" },
  { value: "name-desc", label: "Z–A" },
  { value: "price-asc", label: "$ Low" },
  { value: "price-desc", label: "$ High" },
];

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
    handleEditSave,
    toggleTripItemChecked,
  } = useTripDetail(id);

  const existingItemIds = useMemo(
    () => new Set(tripItems.map((ti) => ti.itemId)),
    [tripItems]
  );

  const [sortOption, setSortOption] = useState<SortOption | null>(null);

  const sortedItems = useMemo(() => {
    if (!sortOption) return tripItems;
    return [...tripItems].sort((a, b) => {
      switch (sortOption) {
        case "name-asc":
          return (a.item?.name ?? "").localeCompare(b.item?.name ?? "");
        case "name-desc":
          return (b.item?.name ?? "").localeCompare(a.item?.name ?? "");
        case "price-asc":
          return (a.price ?? Infinity) - (b.price ?? Infinity);
        case "price-desc":
          return (b.price ?? -Infinity) - (a.price ?? -Infinity);
      }
    });
  }, [tripItems, sortOption]);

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
          <button
            onClick={() =>
              handleStatusChange(
                trip.status === "completed" ? "planning" : "completed"
              )
            }
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "8px 16px",
              borderRadius: 10,
              background:
                trip.status === "completed" ? "#22c55e20" : "transparent",
              border: `1px solid ${trip.status === "completed" ? "#22c55e" : colors.border}`,
              gap: 6,
            }}
          >
            <CheckCircle2
              size={16}
              color={
                trip.status === "completed" ? "#22c55e" : colors.disabled
              }
            />
            <span
              style={{
                fontSize: 13,
                fontWeight: 700,
                color:
                  trip.status === "completed" ? "#22c55e" : colors.disabled,
              }}
            >
              Completed
            </span>
          </button>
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
            <>
              <div className="sort-bar">
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    className={`sort-pill${sortOption === opt.value ? " active" : ""}`}
                    onClick={() =>
                      setSortOption(
                        sortOption === opt.value ? null : opt.value
                      )
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="trip-items-grid">
                {sortedItems.map((ti) => (
                  <TripItemCard
                    key={ti.localId}
                    tripItem={ti}
                    tripStatus={trip.status}
                    lastPrice={
                      ti.item ? getLastPrice(ti.item.localId) : undefined
                    }
                    editingPriceId={editingPriceId}
                    editingPriceValue={editingPriceValue}
                    onEditPriceStart={(localId, currentPrice) => {
                      setEditingPriceId(localId);
                      setEditingPriceValue(
                        currentPrice !== undefined
                          ? currentPrice.toString()
                          : ""
                      );
                    }}
                    onEditPriceChange={setEditingPriceValue}
                    onPriceSave={handlePriceSave}
                    onToggleChecked={toggleTripItemChecked}
                    onEditItem={(item) =>
                      setEditingContext({
                        item,
                        tripItemLocalId: ti.localId,
                        quantity: ti.quantity,
                      })
                    }
                  />
                ))}
              </div>
            </>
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
