import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  // Relative base so the build works from any folder (GitHub Pages, a NAS, a local file server).
  base: "./",
  resolve: {
    // Use the core library's TypeScript source directly; no separate build step needed.
    alias: { "@budget/core": fileURLToPath(new URL("../../packages/core/src/index.ts", import.meta.url)) },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg"],
      manifest: {
        name: "Budget Tracker",
        short_name: "Budget",
        description: "Track accounts, spending, budgets, loans and investments. Your data stays on your device.",
        theme_color: "#0f172a",
        background_color: "#0f172a",
        display: "standalone",
        start_url: "./#quick",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: { globPatterns: ["**/*.{js,css,html,svg,png}"] },
    }),
  ],
  test: { environment: "node", setupFiles: ["test/setup.ts"] },
});
