import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
const workspace = fileURLToPath(new URL('../../../', import.meta.url));
export default defineConfig({
  base: process.env.PAYOUT_FINANCIAL_BASE || '/',
  integrations: [react()], devToolbar: { enabled: false },
  vite: { resolve: { dedupe: ['react', 'react-dom'] }, server: { fs: { allow: [workspace] } }, plugins: [tailwindcss()] },
});
