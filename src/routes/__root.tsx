/// <reference types="vite/client" />
import { type ReactNode, useEffect } from "react";
import {
  Outlet,
  createRootRoute,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { ConvexReactClient } from "convex/react";
import { ConvexBetterAuthProvider } from "@convex-dev/better-auth/react";
import { authClient } from "@/lib/auth-client";
import { ThemeProvider } from "@/context/ThemeContext";
import { WeightProvider } from "@/context/WeightContext";
import { useGrocerySync } from "@/hooks/useGrocerySync";
import { useGroceryStore } from "@/stores/groceryStore";
import globalCss from "@/styles/global.css?url";

function GrocerySync() {
  useEffect(() => {
    useGroceryStore.persist.rehydrate();
  }, []);
  useGrocerySync();
  return null;
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content:
          "width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no",
      },
      { title: "Mentat" },
      { name: "theme-color", content: "#2a9d8f" },
    ],
    links: [{ rel: "stylesheet", href: globalCss }],
  }),
  component: RootComponent,
});

const convex = new ConvexReactClient(
  import.meta.env.VITE_CONVEX_URL as string,
  { unsavedChangesWarning: false }
);

function RootComponent() {
  return (
    <RootDocument>
      <ConvexBetterAuthProvider client={convex} authClient={authClient}>
        <ThemeProvider>
          <GrocerySync />
          <WeightProvider>
            <Outlet />
          </WeightProvider>
        </ThemeProvider>
      </ConvexBetterAuthProvider>
    </RootDocument>
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
