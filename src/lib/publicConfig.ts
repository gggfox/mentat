import { createServerFn } from "@tanstack/react-start";
import { publicConfig, serverEnv } from "./serverEnv";

export const getPublicConfig = createServerFn({ method: "GET" }).handler(() => ({
  ...publicConfig(serverEnv("VITE_CONVEX_URL")),
  showErrorDetail: serverEnv("APP_ENV").APP_ENV === "dev",
}));
