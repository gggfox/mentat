import { createServerFn } from "@tanstack/react-start";
import { publicConfig, runtimeAnalyticsConfig, serverEnv } from "./serverEnv";

export const getPublicConfig = createServerFn({ method: "GET" }).handler(() => ({
  ...publicConfig(serverEnv("VITE_CONVEX_URL")),
  showErrorDetail: serverEnv("SHOW_ERROR_DETAIL").SHOW_ERROR_DETAIL === "true",
  analytics: runtimeAnalyticsConfig(),
}));
