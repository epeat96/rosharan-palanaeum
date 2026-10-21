import { realpathSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwindcss()],
    server: {
      strictPort: true,
      fs: { allow: [new URL('../../../', import.meta.url).pathname, realpathSync(new URL('../../../node_modules/', import.meta.url))] },
    },
  },
});
