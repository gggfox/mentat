import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/context/ThemeContext";

export default function Cart() {
  const { colors } = useTheme();

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        justifyContent: "center",
        alignItems: "center",
        padding: 24,
      }}
    >
      <Ionicons name="cart-outline" size={80} color={colors.disabled} />
      <Text
        style={{
          fontSize: 22,
          fontWeight: "700",
          color: colors.text,
          marginTop: 20,
        }}
      >
        Your Cart is Empty
      </Text>
      <Text
        style={{
          fontSize: 16,
          color: colors.textSecondary,
          marginTop: 8,
          textAlign: "center",
        }}
      >
        Items you purchase will appear here.
      </Text>
    </View>
  );
}
