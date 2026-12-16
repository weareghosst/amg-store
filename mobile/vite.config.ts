import { existsSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  define: {
    "import.meta.env.AMG_FIREBASE": JSON.stringify(existsSync("android/app/google-services.json")),
  },
  server: { port: 5173 },
});
