import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // the inventory's art (src/inventory/art.generated.ts) is one lazily loaded chunk of about 170 KB compressed
  build: { chunkSizeWarningLimit: 700 },
  server: {
    host: "0.0.0.0",
    port: 5173,
    // the API server (apps/server) runs on 3001 in development
    proxy: { "/api": "http://127.0.0.1:3001" },
  },
});
