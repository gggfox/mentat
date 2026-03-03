export const Colors = {
  light: {
    background: "#f5f5f5",
    card: "#ffffff",
    text: "#333333",
    textSecondary: "#888888",
    textTertiary: "#666666",
    accent: "#4169E1",
    border: "#eeeeee",
    disabled: "#cccccc",
    shadow: "#000000",
    tabBarInactive: "#999999",
    iconOnAccent: "#ffffff",
  },
  dark: {
    background: "#121212",
    card: "#1e1e1e",
    text: "#e0e0e0",
    textSecondary: "#aaaaaa",
    textTertiary: "#999999",
    accent: "#4169E1",
    border: "#333333",
    disabled: "#555555",
    shadow: "#000000",
    tabBarInactive: "#666666",
    iconOnAccent: "#ffffff",
  },
} as const;

export type ThemeColors = (typeof Colors)["light"];
