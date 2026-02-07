import { ConvexProvider, ConvexReactClient } from "convex/react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ThemeProvider, useTheme } from "@/context/ThemeContext";
import { WeightProvider } from "@/context/WeightContext";
import { useGrocerySync } from "@/hooks/useGrocerySync";

if (!process.env.EXPO_PUBLIC_CONVEX_URL) {
  throw new Error(
    "EXPO_PUBLIC_CONVEX_URL is not set, please check your .env.local file"
  );
}

const convex = new ConvexReactClient(process.env.EXPO_PUBLIC_CONVEX_URL, {
  unsavedChangesWarning: false,
});

function GrocerySync() {
  useGrocerySync();
  return null;
}

function InnerLayout() {
  const { isDark, colors } = useTheme();
  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="trip/[id]"
          options={{
            headerShown: false,
            animation: "slide_from_right",
          }}
        />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <ConvexProvider client={convex}>
      <ThemeProvider>
        <GrocerySync />
        <WeightProvider>
          <InnerLayout />
        </WeightProvider>
      </ThemeProvider>
    </ConvexProvider>
  );
}
