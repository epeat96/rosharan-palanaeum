import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({
  output: 'server',
  base: process.env.BASE_PATH || '/',
  vite: { plugins: [tailwindcss()], server: { fs: { allow: [process.cwd()] } } },
});
