import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({ integrations: [react()], devToolbar: { enabled: false }, vite: { plugins: [tailwindcss()], server: { fs: { allow: [new URL('../../../', import.meta.url).pathname] } } } });
