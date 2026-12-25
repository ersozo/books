import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Kitaplık",
        short_name: "Kitaplık",
        description: "Evdeki kitapların",
        lang: "tr",
        display: "standalone",
        background_color: "#f5f8f6",
        theme_color: "#f5f8f6",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      // Only the app shell is cached; library data always comes from the API.
      workbox: { navigateFallbackDenylist: [/^\/api\//], globPatterns: ["**/*.{js,css,html,svg,woff2}"] },
    }),
  ],
  server: {
    host: true,
    proxy: { "/api": process.env.API_URL ?? "http://localhost:3000" },
  },
});
