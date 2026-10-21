import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { fileURLToPath } from 'node:url';
export default defineConfig({ integrations: [react()], devToolbar: { enabled: false },
  vite: { resolve: { dedupe: ['react', 'react-dom'] }, server: { fs: { allow: [fileURLToPath(new URL('../../../', import.meta.url))] } } },
});
