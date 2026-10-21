import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
export default defineConfig({
  devToolbar: { enabled: false },
  base: process.env.BASE_PATH || "/",
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
    server: {
      fs: { allow: [fileURLToPath(new URL("../../../../", import.meta.url))] },
    },
  },
});
