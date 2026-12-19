export const Colors = {
  light: {
    background: "#e8eefc",
    card: "#f6f8ff",
    text: "#050d26",
    textSecondary: "#2e3f6b",
    textTertiary: "#2e3f6b",
    accent: "#1c4ed8",
    border: "#9fb1de",
    disabled: "#8a9bc7",
    shadow: "#000000",
    tabBarInactive: "#123aa8",
    iconOnAccent: "#ffffff",
    error: "#a3102e",
  },
  dark: {
    background: "#040814",
    card: "#091227",
    text: "#e6eeff",
    textSecondary: "#9db2e0",
    textTertiary: "#9db2e0",
    accent: "#4b86ff",
    border: "#1d2f63",
    disabled: "#3a4a7a",
    shadow: "#000000",
    tabBarInactive: "#86adff",
    iconOnAccent: "#030918",
    error: "#ff5a73",
  },
} as const;

// The keys come from the light theme. The values are plain strings,
// because `as const` gives each theme different literal types.
export type ThemeColors = Record<keyof (typeof Colors)["light"], string>;
