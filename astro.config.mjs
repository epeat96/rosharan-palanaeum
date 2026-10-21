// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import icon from 'astro-icon';

import node from '@astrojs/node';
import { cspConfiguration } from './src/lib/csp-policy.mjs';

// https://astro.build/config
export default defineConfig({
  site: 'https://projects.epeat.com.py',
  base: process.env.BASE_PATH || '/',
  output: 'server',
  security: { csp: cspConfiguration },
  integrations: [react(), icon()],

  vite: {
    plugins: [tailwindcss()],
  },

  adapter: node({
    mode: 'standalone',
  }),
});