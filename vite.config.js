import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import techdevPwaBuild from "./techdev-pwa-build.mjs";
import techdevPerformance from "./techdev-performance.mjs";

export default defineConfig({
 plugins: [react(), techdevPerformance(), techdevPwaBuild()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/node_modules/react/") || id.includes("/node_modules/react-dom/") || id.includes("/node_modules/scheduler/")) return "react-vendor";
          if (id.includes("/node_modules/@supabase/")) return "supabase";
          if (id.includes("/node_modules/lucide-react/")) return "icons";
        },
      },
    },
  },
});
