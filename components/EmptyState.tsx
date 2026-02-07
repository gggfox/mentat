import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { useTheme } from "@/context/ThemeContext";

interface EmptyStateProps {
  icon: ComponentProps<typeof Ionicons>["name"];
  title: string;
  subtitle: string;
  iconSize?: number;
}

export function EmptyState({
  icon,
  title,
  subtitle,
  iconSize = 72,
}: Readonly<EmptyStateProps>) {
  const { colors } = useTheme();

  return (
    <View style={{ alignItems: "center", paddingTop: 70 }}>
      <Ionicons name={icon} size={iconSize} color={colors.disabled} />
      <Text
        style={{
          fontSize: 19,
          fontWeight: "700",
          color: colors.text,
          marginTop: 18,
        }}
      >
        {title}
      </Text>
      <Text
        style={{
          fontSize: 15,
          color: colors.textSecondary,
          marginTop: 8,
          textAlign: "center",
        }}
      >
        {subtitle}
      </Text>
    </View>
  );
}
