import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Proxies /api/* straight to `boundedbuy serve` in dev so the frontend
// can call relative paths ("/api/catalog") exactly like the same-origin
// production build would once you serve this build's dist/ from
// webapp.py's static-file handler (see StaticFileTests in
// tests/test_webapp.py -- it already serves an index.html if one is
// dropped in the configured web root).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
});
