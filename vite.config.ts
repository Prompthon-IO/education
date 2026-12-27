import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { ephemerisMiddleware } from "./server/ephemeris";

export default defineConfig({
  server: { watch: { ignored: ["**/.cache/solar-system/**"] } },
  plugins: [react(), tailwindcss(), {
    name: "solar-system-ephemeris",
    configureServer(server) { server.middlewares.use(ephemerisMiddleware); },
    configurePreviewServer(server) { server.middlewares.use(ephemerisMiddleware); }
  }],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src")
    }
  }
});
