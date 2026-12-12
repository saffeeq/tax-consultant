import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// One version number for the web and desktop apps: apps/desktop/package.json (Tauri reads it too).
const version = JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8")).version as string;

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  // The web app lives at /app on the same address as the server (tax.keralaservice.org/app/).
  base: "/app/",
  resolve: {
    alias: { "@tax-consultant/engine": fileURLToPath(new URL("../../packages/engine/src/index.ts", import.meta.url)) },
  },
  build: {
    rollupOptions: {
      output: {
        // The pdf.js worker ships as .mjs. Some web hosts don't send .mjs as JavaScript, and the browser
        // then refuses to load it ("Failed to fetch dynamically imported module"), so give it a .js name.
        assetFileNames: (a) => ((a.names?.[0] ?? a.name ?? "").endsWith(".mjs") ? "assets/[name]-[hash].js" : "assets/[name]-[hash][extname]"),
      },
    },
  },
  server: { proxy: { "/api": "http://localhost:3000" } },
  test: { environment: "node" },
});
