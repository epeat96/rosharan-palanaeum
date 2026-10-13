import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { fileURLToPath } from 'node:url';

// The real login handler and middleware run; only the external Torn dependency is replaced.
export default defineConfig({
  output: 'server',
  base: process.env.BASE_PATH || '/',
  integrations: [react()],
  vite: {
    resolve: { alias: [{ find: /^(?:\.\.\/)+lib\/torn-api$/, replacement: fileURLToPath(new URL('./torn-fixture.ts', import.meta.url)) }] },
    server: { fs: { allow: [fileURLToPath(new URL('../../../', import.meta.url))] } },
  },
});
