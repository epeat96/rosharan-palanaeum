import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { realpathSync } from "node:fs";
export default defineConfig({
  devToolbar: { enabled: false },
  base: process.env.BASE_PATH || "/",
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
    server: {
      fs: {
        allow: [
          fileURLToPath(new URL("../../../", import.meta.url)),
          realpathSync(
            fileURLToPath(new URL("../../../node_modules", import.meta.url)),
          ),
        ],
      },
    },
  },
});
