import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({ srcDir: '.', output: 'server', adapter: node({ mode: 'standalone' }), integrations: [react()], vite: { plugins: [tailwindcss()] }, devToolbar: { enabled: false } });
