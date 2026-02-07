import { Text, View, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { useTheme } from "@/context/ThemeContext";

export interface SegmentOption<T extends string = string> {
  value: T;
  label: string;
  icon?: ComponentProps<typeof Ionicons>["name"];
}

interface SegmentedControlProps<T extends string = string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

export function SegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
}: Readonly<SegmentedControlProps<T>>) {
  const { colors } = useTheme();

  return (
    <View
      style={{
        flexDirection: "row",
        backgroundColor: colors.card,
        borderRadius: 12,
        padding: 4,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      {options.map((option) => {
        const isActive = value === option.value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              paddingVertical: 10,
              borderRadius: 10,
              backgroundColor: isActive ? colors.accent : "transparent",
              gap: 6,
            }}
          >
            {option.icon && (
              <Ionicons
                name={option.icon}
                size={16}
                color={isActive ? colors.iconOnAccent : colors.textSecondary}
              />
            )}
            <Text
              style={{
                fontSize: 14,
                fontWeight: "600",
                color: isActive ? colors.iconOnAccent : colors.textSecondary,
              }}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
