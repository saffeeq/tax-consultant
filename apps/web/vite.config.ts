import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // The web app lives at /app on the same address as the server (tax.keralaservice.org/app/).
  base: "/app/",
  resolve: {
    alias: { "@tax-consultant/engine": fileURLToPath(new URL("../../packages/engine/src/index.ts", import.meta.url)) },
  },
  server: { proxy: { "/api": "http://localhost:3000" } },
  test: { environment: "node" },
});
