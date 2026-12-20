import { useMemo } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Glyph } from "@/components/shell/icons";
import { useTripDetail } from "@/hooks/useTripDetail";
import { AuthGuard } from "@/components/AuthGuard";
import { TripItemList } from "@/components/trip/TripItemList";
import { TripBottomBar } from "@/components/trip/TripBottomBar";
import { TripStatusBar } from "@/components/trip/TripStatusBar";
import { AddItemModal } from "@/components/trip/AddItemModal";
import { EditItemModal } from "@/components/trip/EditItemModal";
import { Button, IconButton, TitleBar } from "@/components/ui";
import { formatTripDate } from "@/lib/tripDate";
import "@/components/trip/trip.css";

export const Route = createFileRoute("/trip/$id")({
  component: TripDetailScreen,
});

function TripDetailScreen() {
  const { id } = Route.useParams();
  const navigate = useNavigate();

  const {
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
    handleStatusChange,
    handleAddExistingItem,
    handleCreateAndAddItem,
    handlePriceSave,
    handleQuantityChange,
    handleEditSave,
    handleRemoveItem,
    toggleTripItemChecked,
  } = useTripDetail(id);

  const existingItemIds = useMemo(() => new Set(tripItems.map((ti) => ti.itemId)), [tripItems]);
  const goBack = () => void navigate({ to: "/" });

  if (!trip) {
    return (
      <AuthGuard>
        <div className="screen">
          <div className="page-width trip-page">
            <div className="trip-empty">
              <h2>Trip not found</h2>
              <Button variant="link" onClick={goBack}>
                Go Back
              </Button>
            </div>
          </div>
        </div>
      </AuthGuard>
    );
  }

  const completed = trip.status === "completed";

  return (
    <AuthGuard>
      <div className="screen">
        <div className={`scroll-area page-width trip-page${completed ? "" : " has-bar"}`}>
          <div className="trip-head">
            <IconButton icon={ArrowLeft} label="Back to trips" size={24} tone="strong" onClick={goBack} />
            <TitleBar title={trip.name} />
          </div>

          <div className="trip-toolbar">
            <Button
              variant={completed ? "primary" : "outline"}
              size="sm"
              aria-pressed={completed}
              onClick={() => handleStatusChange(completed ? "planning" : "completed")}
            >
              <Glyph name={completed ? "done" : "planned"} size={16} />
              Completed
            </Button>
            <span className="date">{formatTripDate(trip.createdAt)}</span>
          </div>

          <div className="ch ui-panel" style={{ marginBottom: 12 }}>
            <TripStatusBar itemCount={tripItems.length} checkedCount={checkedCount} total={runningTotal} />
            {allTripItems.length === 0 ? (
              <div className="trip-empty" style={{ paddingTop: 24 }}>
                <Glyph name="bag" size={48} />
                <h2>No items yet</h2>
                <p>Add items to your grocery list</p>
              </div>
            ) : (
              <TripItemList
                items={allTripItems}
                tripStatus={trip.status}
                undo={undo}
                getLastPrice={getLastPrice}
                onPriceSave={handlePriceSave}
                onQuantityChange={handleQuantityChange}
                onToggleChecked={toggleTripItemChecked}
                onEditItem={(item, ti) =>
                  setEditingContext({ item, tripItemLocalId: ti.localId, quantity: ti.quantity })
                }
                onRemove={handleRemoveItem}
              />
            )}
          </div>
        </div>

        <TripBottomBar tripStatus={trip.status} onAddPress={() => setShowAddModal(true)} />

        <AddItemModal
          visible={showAddModal}
          onDismiss={() => setShowAddModal(false)}
          existingItemIds={existingItemIds}
          onAddExistingItem={handleAddExistingItem}
          onCreateAndAddItem={handleCreateAndAddItem}
        />

        <EditItemModal editing={editingContext} onDismiss={() => setEditingContext(null)} onSave={handleEditSave} />
      </div>
    </AuthGuard>
  );
}
