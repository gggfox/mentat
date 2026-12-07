/// <reference types="vite/client" />
import { type ReactNode, useEffect } from "react";
import {
  Outlet,
  createRootRoute,
  HeadContent,
  type ErrorComponentProps,
  Scripts,
} from "@tanstack/react-router";
import { ConvexReactClient } from "convex/react";
import { ConvexBetterAuthProvider } from "@convex-dev/better-auth/react";
import { authClient } from "@/lib/auth-client";
import { clientEnv } from "@/lib/env";
import { ThemeProvider } from "@/context/ThemeContext";
import { WeightProvider } from "@/context/WeightContext";
import { useGrocerySync } from "@/hooks/useGrocerySync";
import { useGroceryStore } from "@/stores/groceryStore";
import { useHabitSync } from "@/hooks/useHabitSync";
import { useHabitStore } from "@/stores/habitStore";
import { ErrorNotice } from "@/components/ErrorNotice";
import { RouteError } from "@/components/RouteError";
import globalCss from "@/styles/global.css?url";

function GrocerySync() {
  useEffect(() => {
    useGroceryStore.persist.rehydrate();
  }, []);
  useGrocerySync();
  return null;
}

function HabitSync() {
  useEffect(() => {
    useHabitStore.persist.rehydrate();
  }, []);
  useHabitSync();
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
      { name: "theme-color", content: "#4169E1" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
    ],
    links: [
      { rel: "stylesheet", href: globalCss },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
    ],
  }),
  component: RootComponent,
  errorComponent: RootError,
});

const convex = new ConvexReactClient(clientEnv().VITE_CONVEX_URL, {
  unsavedChangesWarning: false,
});

function RootComponent() {
  return (
    <RootDocument>
      <ConvexBetterAuthProvider client={convex} authClient={authClient}>
        <ThemeProvider>
          <GrocerySync />
          <HabitSync />
          <WeightProvider>
            <Outlet />
          </WeightProvider>
          <ErrorNotice />
        </ThemeProvider>
      </ConvexBetterAuthProvider>
    </RootDocument>
  );
}

function RootError(props: Readonly<ErrorComponentProps>) {
  return (
    <RootDocument>
      <RouteError {...props} />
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
