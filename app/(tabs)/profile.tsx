import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme, type ThemeMode } from "@/context/ThemeContext";
import { SegmentedControl, type SegmentOption } from "@/components/SegmentedControl";

const themeModes: SegmentOption<ThemeMode>[] = [
  { value: "light", label: "Light", icon: "sunny-outline" },
  { value: "dark", label: "Dark", icon: "moon-outline" },
  { value: "system", label: "System", icon: "phone-portrait-outline" },
];

export default function Profile() {
  const { colors, mode, setMode } = useTheme();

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
      <View
        style={{
          width: 100,
          height: 100,
          borderRadius: 50,
          backgroundColor: colors.accent,
          justifyContent: "center",
          alignItems: "center",
          marginBottom: 20,
        }}
      >
        <Ionicons name="person" size={50} color={colors.iconOnAccent} />
      </View>
      <Text
        style={{
          fontSize: 22,
          fontWeight: "700",
          color: colors.text,
        }}
      >
        Guest User
      </Text>
      <Text
        style={{
          fontSize: 16,
          color: colors.textSecondary,
          marginTop: 8,
          textAlign: "center",
        }}
      >
        Sign in to track your orders and manage your account.
      </Text>

      {/* Theme Mode Selector */}
      <View style={{ marginTop: 40, width: "100%" }}>
        <Text
          style={{
            fontSize: 14,
            fontWeight: "600",
            color: colors.textSecondary,
            textTransform: "uppercase",
            letterSpacing: 1,
            marginBottom: 12,
            textAlign: "center",
          }}
        >
          Appearance
        </Text>
        <SegmentedControl
          options={themeModes}
          value={mode}
          onChange={setMode}
        />
      </View>
    </View>
  );
}
