import { Text, View, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/context/ThemeContext";

interface QuantityControlProps {
  value: number;
  onChange: (newValue: number) => void;
  step?: number;
  min?: number;
  formatValue?: (v: number) => string;
}

export function QuantityControl({
  value,
  onChange,
  step = 1,
  min = 0.1,
  formatValue,
}: Readonly<QuantityControlProps>) {
  const { colors } = useTheme();

  const displayValue = formatValue ? formatValue(value) : String(value);

  const buttonStyle = {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.background,
    justifyContent: "center" as const,
    alignItems: "center" as const,
    borderWidth: 1,
    borderColor: colors.border,
  };

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Pressable
        onPress={() => onChange(Math.max(min, value - step))}
        style={buttonStyle}
      >
        <Ionicons name="remove" size={16} color={colors.textSecondary} />
      </Pressable>

      <Text
        style={{
          fontSize: 15,
          fontWeight: "600",
          color: colors.text,
          minWidth: 24,
          textAlign: "center",
        }}
      >
        {displayValue}
      </Text>

      <Pressable onPress={() => onChange(value + step)} style={buttonStyle}>
        <Ionicons name="add" size={16} color={colors.textSecondary} />
      </Pressable>
    </View>
  );
}
