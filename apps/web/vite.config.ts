import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => ({
  build:
    mode === "standalone"
      ? {
          outDir: "dist-standalone",
          rolldownOptions: { output: { codeSplitting: false } },
        }
      : undefined,
  server: {
    proxy: {
      "/terms": "http://127.0.0.1:3100",
      "/privacy": "http://127.0.0.1:3100",
      "/api": { target: "http://127.0.0.1:3100", ws: true },
    },
  },
  plugins: [react(), tailwindcss()],
}));
