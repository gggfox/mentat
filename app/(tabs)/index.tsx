import { useState } from "react";
import {
  Text,
  View,
  Pressable,
  ScrollView,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useShallow } from "zustand/react/shallow";
import { useTheme } from "@/context/ThemeContext";
import { useGroceryStore } from "@/stores/groceryStore";
import { STATUS_CONFIG } from "@/constants/TripStatus";
import { ScreenHeader } from "@/components/ScreenHeader";
import { EmptyState } from "@/components/EmptyState";
import { BottomSheetModal } from "@/components/BottomSheetModal";
import { FormField, ThemedTextInput } from "@/components/FormField";

export default function TripsScreen() {
  const { colors } = useTheme();
  const { trips, createTrip, deleteTrip, getTripItems } = useGroceryStore(
    useShallow((s) => ({
      trips: s.trips,
      tripItems: s.tripItems, // subscribed for reactivity (getTripItems reads it)
      createTrip: s.createTrip,
      deleteTrip: s.deleteTrip,
      getTripItems: s.getTripItems,
    }))
  );
  const router = useRouter();
  const [showModal, setShowModal] = useState(false);
  const [newTripName, setNewTripName] = useState("");

  const sortedTrips = [...trips].sort((a, b) => b.createdAt - a.createdAt);

  const handleCreateTrip = () => {
    const name = newTripName.trim();
    if (!name) return;
    const trip = createTrip(name);
    setNewTripName("");
    setShowModal(false);
    router.push(`/trip/${trip.localId}`);
  };

  const handleDeleteTrip = (localId: string, name: string) => {
    Alert.alert("Delete Trip", `Are you sure you want to delete "${name}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => deleteTrip(localId),
      },
    ]);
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
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title="Grocery Trips" subtitle="Plan your shopping lists" />

      {/* Trip list */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
      >
        {sortedTrips.length === 0 ? (
          <EmptyState
            icon="basket-outline"
            title="No Trips Yet"
            subtitle="Create your first grocery trip to get started."
            iconSize={80}
          />
        ) : (
          sortedTrips.map((trip) => {
            const items = getTripItems(trip.localId);
            const status = STATUS_CONFIG[trip.status];
            const total = items.reduce((sum, ti) => {
              if (ti.price !== undefined) {
                return sum + ti.quantity * ti.price;
              }
              return sum;
            }, 0);

            return (
              <Pressable
                key={trip.localId}
                onPress={() => router.push(`/trip/${trip.localId}`)}
                onLongPress={() => handleDeleteTrip(trip.localId, trip.name)}
                style={{
                  backgroundColor: colors.card,
                  borderRadius: 14,
                  padding: 16,
                  marginBottom: 12,
                  shadowColor: colors.shadow,
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.08,
                  shadowRadius: 4,
                  elevation: 2,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        fontSize: 18,
                        fontWeight: "700",
                        color: colors.text,
                      }}
                    >
                      {trip.name}
                    </Text>
                    <Text
                      style={{
                        fontSize: 14,
                        color: colors.textSecondary,
                        marginTop: 4,
                      }}
                    >
                      {formatDate(trip.createdAt)}
                    </Text>
                  </View>

                  {/* Status badge */}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      backgroundColor: status.color + "18",
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 20,
                      gap: 4,
                    }}
                  >
                    <Ionicons
                      name={status.icon as any}
                      size={14}
                      color={status.color}
                    />
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "700",
                        color: status.color,
                      }}
                    >
                      {status.label}
                    </Text>
                  </View>
                </View>

                {/* Footer stats */}
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    marginTop: 12,
                    paddingTop: 12,
                    borderTopWidth: 1,
                    borderTopColor: colors.border,
                  }}
                >
                  <Text style={{ fontSize: 14, color: colors.textTertiary }}>
                    {items.length} {items.length === 1 ? "item" : "items"}
                  </Text>
                  {total > 0 && (
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: "700",
                        color: colors.accent,
                      }}
                    >
                      ${total.toFixed(2)}
                    </Text>
                  )}
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      {/* FAB - Create Trip */}
      <Pressable
        onPress={() => setShowModal(true)}
        style={{
          position: "absolute",
          bottom: 100,
          right: 20,
          width: 56,
          height: 56,
          borderRadius: 28,
          backgroundColor: colors.accent,
          justifyContent: "center",
          alignItems: "center",
          shadowColor: colors.shadow,
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.25,
          shadowRadius: 8,
          elevation: 6,
        }}
      >
        <Ionicons name="add" size={28} color={colors.iconOnAccent} />
      </Pressable>

      {/* Create Trip Modal */}
      <BottomSheetModal
        visible={showModal}
        onDismiss={() => setShowModal(false)}
        position="center"
      >
        <Text
          style={{
            fontSize: 20,
            fontWeight: "700",
            color: colors.text,
            marginBottom: 16,
          }}
        >
          New Grocery Trip
        </Text>
        <FormField label="Trip Name" required>
          <ThemedTextInput
            value={newTripName}
            onChangeText={setNewTripName}
            placeholder="e.g. Weekly Groceries, Costco Run"
            autoFocus
            onSubmitEditing={handleCreateTrip}
            style={{ padding: 14 }}
          />
        </FormField>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "flex-end",
            marginTop: 20,
            gap: 12,
          }}
        >
          <Pressable
            onPress={() => {
              setShowModal(false);
              setNewTripName("");
            }}
            style={{
              paddingHorizontal: 20,
              paddingVertical: 10,
              borderRadius: 8,
            }}
          >
            <Text
              style={{
                fontSize: 16,
                fontWeight: "600",
                color: colors.textSecondary,
              }}
            >
              Cancel
            </Text>
          </Pressable>
          <Pressable
            onPress={handleCreateTrip}
            style={{
              backgroundColor: newTripName.trim()
                ? colors.accent
                : colors.disabled,
              paddingHorizontal: 24,
              paddingVertical: 10,
              borderRadius: 8,
            }}
          >
            <Text
              style={{
                fontSize: 16,
                fontWeight: "600",
                color: colors.iconOnAccent,
              }}
            >
              Create
            </Text>
          </Pressable>
        </View>
      </BottomSheetModal>
    </View>
  );
}
