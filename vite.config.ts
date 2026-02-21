import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { VitePWA } from "vite-plugin-pwa";
import { nitro } from "nitro/vite";

export default defineConfig({
  server: { port: 3000 },
  ssr: {
    noExternal: ["@convex-dev/better-auth"],
  },
  plugins: [
    tsconfigPaths(),
    tanstackStart(),
    nitro(),
    viteReact(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Mentat",
        short_name: "Mentat",
        theme_color: "#2a9d8f",
        background_color: "#f5f5f5",
        display: "standalone",
        start_url: "/",
        icons: [
          {
            src: "/icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
          },
        ],
      },
      workbox: {
        navigateFallback: undefined,
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\.convex\.cloud\/.*/,
            handler: "NetworkOnly",
          },
        ],
      },
    }),
  ],
});
