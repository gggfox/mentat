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
    error: "#d92d20",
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
    error: "#ff6b6b",
  },
} as const;

// The keys come from the light theme. The values are plain strings,
// because `as const` gives each theme different literal types.
export type ThemeColors = Record<keyof (typeof Colors)["light"], string>;
