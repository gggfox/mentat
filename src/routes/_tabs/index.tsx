import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ChevronDown, Plus } from "lucide-react";
import { Glyph } from "@/components/shell/icons";
import { useShallow } from "zustand/react/shallow";
import { useGroceryStore, type Trip } from "@/stores/groceryStore";
import { STATUS_CONFIG } from "@/constants/TripStatus";
import { BottomSheetModal } from "@/components/BottomSheetModal";
import { FormField } from "@/components/FormField";
import { Button, HoldToRemove, Input, TitleBar, UndoRow, useUndoableRemove } from "@/components/ui";
import { isImeComposing } from "@/utils/isImeComposing";
import { formatTripDate } from "@/lib/tripDate";
import "@/components/trip/trip.css";

export const Route = createFileRoute("/_tabs/")({
  component: TripsScreen,
});

type TripRowProps = {
  trip: Trip;
  itemCount: number;
  total: number;
  open: boolean;
  onOpenTrip: () => void;
  onToggle: () => void;
  onRemove: () => void;
};

function TripRow({ trip, itemCount, total, open, onOpenTrip, onToggle, onRemove }: Readonly<TripRowProps>) {
  const status = STATUS_CONFIG[trip.status] ?? STATUS_CONFIG.planning;
  const drawerId = `trip-row-${trip.localId}`;
  const done = trip.status === "completed";
  return (
    <li className={`ch trip-row${open ? " open" : ""}${done ? " done" : ""}`}>
      <div className="head">
        <button type="button" className="open" onClick={onOpenTrip}>
          <span className="mark">
            <Glyph name={done ? "done" : "planned"} size={28} />
          </span>
          <span className="name">{trip.name}</span>
          <span className="meta">
            <span>{formatTripDate(trip.createdAt)}</span>
            <span className="state">{status.label}</span>
          </span>
          <span className="meta">
            <span>
              {itemCount} {itemCount === 1 ? "item" : "items"}
            </span>
            {total > 0 ? <b>${total.toFixed(2)}</b> : <span>No prices</span>}
          </span>
        </button>
        <button
          type="button"
          className="toggle"
          aria-expanded={open}
          aria-controls={drawerId}
          aria-label={`More options for ${trip.name}`}
          onClick={onToggle}
        >
          <ChevronDown className="chev" size={20} aria-hidden />
        </button>
      </div>
      {open && (
        <div className="drawer" id={drawerId}>
          <HoldToRemove name={trip.name} onRemove={onRemove} />
        </div>
      )}
    </li>
  );
}

function TripsScreen() {
  const { trips, createTrip, deleteTrip, getTripItems } = useGroceryStore(
    useShallow((s) => ({
      trips: s.trips,
      tripItems: s.tripItems,
      createTrip: s.createTrip,
      deleteTrip: s.deleteTrip,
      getTripItems: s.getTripItems,
    })),
  );
  const navigate = useNavigate();
  const undo = useUndoableRemove<string>(deleteTrip);
  const [showModal, setShowModal] = useState(false);
  const [newTripName, setNewTripName] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const sortedTrips = [...trips].sort((a, b) => b.createdAt - a.createdAt);
  const visibleCount = sortedTrips.filter((trip) => !undo.isPending(trip.localId)).length;

  const handleCreateTrip = () => {
    const name = newTripName.trim();
    if (!name) return;
    const trip = createTrip(name);
    setNewTripName("");
    setShowModal(false);
    void navigate({ to: "/trip/$id", params: { id: trip.localId } });
  };

  return (
    <div className="screen">
      <div className="scroll-area page-width trip-page">
        <TitleBar
          title="Trips"
          meta={
            <Button size="sm" icon={Plus} onClick={() => setShowModal(true)}>
              New trip
            </Button>
          }
        />

        {sortedTrips.length === 0 ? (
          <div className="trip-empty">
            <Glyph name="basket" size={72} />
            <h2>No Trips Yet</h2>
            <p>Create your first grocery trip to get started.</p>
          </div>
        ) : (
          <>
            <p className="ui-label" style={{ margin: "0 0 10px" }}>
              {visibleCount} {visibleCount === 1 ? "trip" : "trips"}
            </p>
            <ul className="trip-list" style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {sortedTrips.map((trip) => {
                if (undo.isPending(trip.localId)) {
                  return (
                    <li key={trip.localId} className="trip-undo">
                      <UndoRow label={trip.name} onUndo={() => undo.undo(trip.localId)} />
                    </li>
                  );
                }
                const items = getTripItems(trip.localId);
                const total = items.reduce(
                  (sum, ti) => (ti.price !== undefined ? sum + ti.quantity * ti.price : sum),
                  0,
                );
                return (
                  <TripRow
                    key={trip.localId}
                    trip={trip}
                    itemCount={items.length}
                    total={total}
                    open={openId === trip.localId}
                    onOpenTrip={() => void navigate({ to: "/trip/$id", params: { id: trip.localId } })}
                    onToggle={() => setOpenId(openId === trip.localId ? null : trip.localId)}
                    onRemove={() => {
                      setOpenId(null);
                      undo.remove(trip.localId, trip.name);
                    }}
                  />
                );
              })}
            </ul>
          </>
        )}
      </div>

      <BottomSheetModal visible={showModal} onDismiss={() => setShowModal(false)} position="center">
        <h2 className="ui-label" style={{ margin: "0 0 16px", fontSize: 16, color: "var(--ink)" }}>
          New Grocery Trip
        </h2>
        <FormField label="Trip Name" required>
          <Input
            value={newTripName}
            onChange={(e) => setNewTripName(e.target.value)}
            placeholder="e.g. Weekly Groceries, Costco Run"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter" && !isImeComposing(e)) handleCreateTrip();
            }}
          />
        </FormField>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20, gap: 12 }}>
          <Button
            variant="ghost"
            onClick={() => {
              setShowModal(false);
              setNewTripName("");
            }}
          >
            Cancel
          </Button>
          <Button onClick={handleCreateTrip} disabled={!newTripName.trim()}>
            Create
          </Button>
        </div>
      </BottomSheetModal>
    </div>
  );
}
