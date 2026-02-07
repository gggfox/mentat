import { Text, View, Pressable, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/context/ThemeContext";
import type { TripStatus } from "@/stores/groceryStore";

interface TripBottomBarProps {
  itemCount: number;
  checkedCount: number;
  total: number;
  tripStatus: TripStatus;
  onAddPress: () => void;
}

export function TripBottomBar({
  itemCount,
  checkedCount,
  total,
  tripStatus,
  onAddPress,
}: Readonly<TripBottomBarProps>) {
  const { colors } = useTheme();

  return (
    <View
      style={{
        position: "absolute",
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: colors.card,
        borderTopWidth: 1,
        borderTopColor: colors.border,
        paddingHorizontal: 20,
        paddingTop: 14,
        paddingBottom: Platform.OS === "ios" ? 34 : 16,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <View>
          <Text style={{ fontSize: 13, color: colors.textSecondary }}>
            {itemCount} {itemCount === 1 ? "item" : "items"}
            {tripStatus !== "planning" &&
              ` · ${checkedCount}/${itemCount} checked`}
          </Text>
          <Text
            style={{
              fontSize: 22,
              fontWeight: "800",
              color: colors.text,
              marginTop: 2,
            }}
          >
            ${total.toFixed(2)}
          </Text>
        </View>

        {tripStatus !== "completed" && (
          <Pressable
            onPress={onAddPress}
            style={{
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: colors.accent,
              paddingHorizontal: 20,
              paddingVertical: 12,
              borderRadius: 12,
              gap: 6,
            }}
          >
            <Ionicons name="add" size={20} color={colors.iconOnAccent} />
            <Text
              style={{
                fontSize: 15,
                fontWeight: "700",
                color: colors.iconOnAccent,
              }}
            >
              Add Item
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
