import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  devToolbar: { enabled: false },
  integrations: [react()],
  vite: { plugins: [tailwindcss()], server: { fs: { allow: [fileURLToPath(new URL('../../../', import.meta.url)), realpathSync(new URL('../../../node_modules', import.meta.url))] } } },
});
