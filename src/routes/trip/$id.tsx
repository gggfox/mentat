import { useMemo } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "@/components/ui/icons";
import { Glyph } from "@/components/shell/icons";
import { useTripDetail } from "@/hooks/useTripDetail";
import { AuthGuard } from "@/components/AuthGuard";
import { TripItemList } from "@/components/trip/TripItemList";
import { TripBottomBar } from "@/components/trip/TripBottomBar";
import { TripStatusBar } from "@/components/trip/TripStatusBar";
import { AddItemModal } from "@/components/trip/AddItemModal";
import { EditItemModal } from "@/components/trip/EditItemModal";
import { Button, EmptyState, IconButton, Page, Panel } from "@/components/ui";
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
    prices,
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
        <Page title="Trip">
          <EmptyState
            icon={<Glyph name="basket" size={72} />}
            title="Trip not found"
            action={
              <Button variant="link" onClick={goBack}>
                Go Back
              </Button>
            }
          />
        </Page>
      </AuthGuard>
    );
  }

  const completed = trip.status === "completed";

  return (
    <AuthGuard>
      <Page
        title={trip.name}
        className={completed ? "" : "has-bar"}
        leading={<IconButton icon={ArrowLeft} label="Back to trips" size={24} tone="strong" onClick={goBack} />}
        overlay={
          <>
            <TripBottomBar tripStatus={trip.status} onAddPress={() => setShowAddModal(true)} />
            <AddItemModal
              visible={showAddModal}
              onDismiss={() => setShowAddModal(false)}
              existingItemIds={existingItemIds}
              onAddExistingItem={handleAddExistingItem}
              onCreateAndAddItem={handleCreateAndAddItem}
            />
            <EditItemModal editing={editingContext} onDismiss={() => setEditingContext(null)} onSave={handleEditSave} />
          </>
        }
      >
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

        <Panel>
          <TripStatusBar
            itemCount={tripItems.length}
            checkedCount={checkedCount}
            total={runningTotal}
            priceSummary={prices.summary}
          />
          {allTripItems.length === 0 ? (
            <EmptyState icon={<Glyph name="bag" size={48} />} title="No items yet">
              Add items to your grocery list
            </EmptyState>
          ) : (
            <TripItemList
              items={allTripItems}
              tripStatus={trip.status}
              undo={undo}
              getLastPrice={getLastPrice}
              priceChanges={prices.changes}
              onPriceSave={handlePriceSave}
              onQuantityChange={handleQuantityChange}
              onToggleChecked={toggleTripItemChecked}
              onEditItem={(item, ti) => setEditingContext({ item, tripItemLocalId: ti.localId, quantity: ti.quantity })}
              onRemove={handleRemoveItem}
            />
          )}
        </Panel>
      </Page>
    </AuthGuard>
  );
}
