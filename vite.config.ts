import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { VitePWA } from "vite-plugin-pwa";
import { nitro } from "nitro/vite";

function authProxyPlugin(): Plugin {
  return {
    name: "auth-proxy",
    configureServer(server) {
      server.middlewares.use("/api/auth", async (req, res, next) => {
        const convexSiteUrl = process.env["VITE_CONVEX_SITE_URL"];
        if (!convexSiteUrl) return next();

        const url = new URL(req.url || "/", "http://localhost");
        const targetUrl = `${convexSiteUrl}/api/auth${url.pathname}${url.search}`;

        const headers = new Headers();
        for (const [key, val] of Object.entries(req.headers)) {
          if (val) headers.set(key, Array.isArray(val) ? val.join(", ") : val);
        }
        headers.set("host", new URL(convexSiteUrl).host);
        headers.set("accept-encoding", "application/json");

        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const body = chunks.length ? Buffer.concat(chunks) : undefined;

        try {
          const upstream = await fetch(targetUrl, {
            method: req.method || "GET",
            headers,
            redirect: "manual",
            body,
            // @ts-expect-error duplex needed for streaming
            duplex: "half",
          });

          res.statusCode = upstream.status;
          res.statusMessage = upstream.statusText;

          for (const [key, value] of upstream.headers.entries()) {
            if (key.toLowerCase() === "set-cookie") continue;
            res.setHeader(key, value);
          }
          for (const cookie of upstream.headers.getSetCookie()) {
            res.appendHeader("set-cookie", cookie);
          }

          const resBody = await upstream.arrayBuffer();
          res.end(Buffer.from(resBody));
        } catch (err) {
          console.error("auth-proxy failed", targetUrl, err);
          next(err);
        }
      });
    },
  };
}

const EXCALIDRAW_SERVER_STUB = fileURLToPath(
  new URL("./src/components/editor/excalidrawServerStub.ts", import.meta.url),
);

function excalidrawServerStubPlugin(): Plugin {
  return {
    name: "excalidraw-server-stub",
    enforce: "pre",
    resolveId(source) {
      if (this.environment.config.consumer !== "server") return null;
      if (source === "@excalidraw/excalidraw") return EXCALIDRAW_SERVER_STUB;
      if (source.startsWith("@excalidraw/excalidraw/") && source.endsWith(".css")) return "\0empty-css";
      return null;
    },
    load(id) {
      return id === "\0empty-css" ? "export default {};" : null;
    },
  };
}

export default defineConfig({
  server: { port: 3000 },
  define: { "process.env.IS_PREACT": JSON.stringify("false") },
  ssr: {
    noExternal: ["@convex-dev/better-auth"],
  },
  plugins: [
    authProxyPlugin(),
    excalidrawServerStubPlugin(),
    tsconfigPaths(),
    tanstackStart(),
    nitro({ compressPublicAssets: { gzip: true, brotli: true } }),
    viteReact(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Mentat",
        short_name: "Mentat",
        theme_color: "#4169E1",
        background_color: "#000000",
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
