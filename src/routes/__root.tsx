/// <reference types="vite/client" />
import { type ReactNode, useEffect } from "react";
import {
  Outlet,
  createRootRoute,
  HeadContent,
  type ErrorComponentProps,
  Scripts,
  useRouterState,
} from "@tanstack/react-router";
import { ConvexReactClient } from "convex/react";
import { ConvexBetterAuthProvider } from "@convex-dev/better-auth/react";
import { authClient } from "@/lib/auth-client";
import { detailFlag } from "@/lib/errorDetail";
import { getPublicConfig } from "@/lib/publicConfig";
import { startClientAnalytics } from "@/lib/analytics/client";
import { DialogProvider } from "@/components/ui/Dialog";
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
        content: "width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no",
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
  loader: () => getPublicConfig(),
  shouldReload: false,
  component: RootComponent,
  errorComponent: RootError,
});

let convex: ConvexReactClient | undefined;

function convexClient(url: string): ConvexReactClient {
  if (convex?.url !== url) convex = new ConvexReactClient(url, { unsavedChangesWarning: false });
  return convex;
}

function RootComponent() {
  const { convexUrl, analytics } = Route.useLoaderData();
  useEffect(() => startClientAnalytics(analytics), [analytics]);
  return (
    <RootDocument>
      <ConvexBetterAuthProvider client={convexClient(convexUrl)} authClient={authClient}>
        <ThemeProvider>
          <GrocerySync />
          <HabitSync />
          <DialogProvider>
            <WeightProvider>
              <Outlet />
            </WeightProvider>
            <ErrorNotice />
          </DialogProvider>
        </ThemeProvider>
      </ConvexBetterAuthProvider>
    </RootDocument>
  );
}

function RootError(props: Readonly<ErrorComponentProps>) {
  const showDetail = useRouterState({ select: (state) => detailFlag(state.matches[0]?.loaderData) });
  return (
    <RootDocument>
      <RouteError {...props} showDetail={showDetail} />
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
