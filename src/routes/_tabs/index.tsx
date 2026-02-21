import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Plus, ShoppingBasket, Pencil, ShoppingCart, CheckCircle2 } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useTheme } from "@/context/ThemeContext";
import { useGroceryStore } from "@/stores/groceryStore";
import { STATUS_CONFIG } from "@/constants/TripStatus";
import { ScreenHeader } from "@/components/ScreenHeader";
import { EmptyState } from "@/components/EmptyState";
import { BottomSheetModal } from "@/components/BottomSheetModal";
import { FormField, ThemedTextInput } from "@/components/FormField";

export const Route = createFileRoute("/_tabs/")({
  component: TripsScreen,
});

const STATUS_ICONS: Record<string, React.FC<{ size: number; color: string }>> = {
  pencil: Pencil,
  cart: ShoppingCart,
  "check-circle": CheckCircle2,
};

function TripsScreen() {
  const { colors } = useTheme();
  const { trips, createTrip, deleteTrip, getTripItems } = useGroceryStore(
    useShallow((s) => ({
      trips: s.trips,
      tripItems: s.tripItems,
      createTrip: s.createTrip,
      deleteTrip: s.deleteTrip,
      getTripItems: s.getTripItems,
    }))
  );
  const navigate = useNavigate();
  const [showModal, setShowModal] = useState(false);
  const [newTripName, setNewTripName] = useState("");

  const sortedTrips = [...trips].sort((a, b) => b.createdAt - a.createdAt);

  const handleCreateTrip = () => {
    const name = newTripName.trim();
    if (!name) return;
    const trip = createTrip(name);
    setNewTripName("");
    setShowModal(false);
    navigate({ to: "/trip/$id", params: { id: trip.localId } });
  };

  const handleDeleteTrip = (localId: string, name: string) => {
    if (window.confirm(`Are you sure you want to delete "${name}"?`)) {
      deleteTrip(localId);
    }
  };

  const formatDate = (timestamp: number) => {
    const d = new Date(timestamp);
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  return (
    <div className="screen">
      <ScreenHeader title="Grocery Trips" subtitle="Plan your shopping lists" />

      <div className="scroll-area" style={{ padding: 16, paddingBottom: 100 }}>
        {sortedTrips.length === 0 ? (
          <EmptyState
            icon={ShoppingBasket}
            title="No Trips Yet"
            subtitle="Create your first grocery trip to get started."
            iconSize={80}
          />
        ) : (
          sortedTrips.map((trip) => {
            const items = getTripItems(trip.localId);
            const status = STATUS_CONFIG[trip.status];
            const StatusIcon = STATUS_ICONS[status.icon];
            const total = items.reduce((sum, ti) => {
              if (ti.price !== undefined) {
                return sum + ti.quantity * ti.price;
              }
              return sum;
            }, 0);

            return (
              <div
                key={trip.localId}
                onClick={() =>
                  navigate({ to: "/trip/$id", params: { id: trip.localId } })
                }
                onContextMenu={(e) => {
                  e.preventDefault();
                  handleDeleteTrip(trip.localId, trip.name);
                }}
                className="card"
                style={{
                  padding: 16,
                  marginBottom: 12,
                  cursor: "pointer",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <span
                      style={{
                        fontSize: 18,
                        fontWeight: 700,
                        color: colors.text,
                      }}
                    >
                      {trip.name}
                    </span>
                    <p
                      style={{
                        fontSize: 14,
                        color: colors.textSecondary,
                        marginTop: 4,
                      }}
                    >
                      {formatDate(trip.createdAt)}
                    </p>
                  </div>

                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      background: status.color + "18",
                      padding: "5px 10px",
                      borderRadius: 20,
                      fontSize: 12,
                      fontWeight: 700,
                      color: status.color,
                    }}
                  >
                    {StatusIcon && <StatusIcon size={14} color={status.color} />}
                    {status.label}
                  </span>
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    marginTop: 12,
                    paddingTop: 12,
                    borderTop: `1px solid ${colors.border}`,
                  }}
                >
                  <span style={{ fontSize: 14, color: colors.textTertiary }}>
                    {items.length} {items.length === 1 ? "item" : "items"}
                  </span>
                  {total > 0 && (
                    <span
                      style={{
                        fontSize: 14,
                        fontWeight: 700,
                        color: colors.accent,
                      }}
                    >
                      ${total.toFixed(2)}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* FAB */}
      <button className="fab" onClick={() => setShowModal(true)}>
        <Plus size={28} color={colors.iconOnAccent} />
      </button>

      {/* Create Trip Modal */}
      <BottomSheetModal
        visible={showModal}
        onDismiss={() => setShowModal(false)}
        position="center"
      >
        <span
          style={{
            fontSize: 20,
            fontWeight: 700,
            color: colors.text,
            display: "block",
            marginBottom: 16,
          }}
        >
          New Grocery Trip
        </span>
        <FormField label="Trip Name" required>
          <ThemedTextInput
            value={newTripName}
            onChange={(e) => setNewTripName(e.target.value)}
            placeholder="e.g. Weekly Groceries, Costco Run"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreateTrip();
            }}
          />
        </FormField>
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            marginTop: 20,
            gap: 12,
          }}
        >
          <button
            onClick={() => {
              setShowModal(false);
              setNewTripName("");
            }}
            style={{
              padding: "10px 20px",
              borderRadius: 8,
              fontSize: 16,
              fontWeight: 600,
              color: colors.textSecondary,
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleCreateTrip}
            style={{
              background: newTripName.trim()
                ? colors.accent
                : colors.disabled,
              padding: "10px 24px",
              borderRadius: 8,
              fontSize: 16,
              fontWeight: 600,
              color: colors.iconOnAccent,
            }}
          >
            Create
          </button>
        </div>
      </BottomSheetModal>
    </div>
  );
}
