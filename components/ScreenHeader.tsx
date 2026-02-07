import React from "react";
import { Text, View } from "react-native";
import { useTheme } from "@/context/ThemeContext";

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  left?: React.ReactNode;
  children?: React.ReactNode;
}

export function ScreenHeader({
  title,
  subtitle,
  left,
  children,
}: Readonly<ScreenHeaderProps>) {
  const { colors } = useTheme();

  return (
    <View
      style={{
        paddingTop: 60,
        paddingHorizontal: 20,
        paddingBottom: 16,
        backgroundColor: colors.card,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginBottom: children ? 14 : 0,
        }}
      >
        {left && <View style={{ marginRight: 12 }}>{left}</View>}
        <View style={{ flex: 1 }}>
          <Text
            style={{
              fontSize: left ? 22 : 28,
              fontWeight: "800",
              color: colors.text,
            }}
            numberOfLines={1}
          >
            {title}
          </Text>
          {subtitle && (
            <Text
              style={{
                fontSize: 15,
                color: colors.textSecondary,
                marginTop: 4,
              }}
            >
              {subtitle}
            </Text>
          )}
        </View>
      </View>
      {children}
    </View>
  );
}
