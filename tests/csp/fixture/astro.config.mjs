import { fileURLToPath } from 'node:url';
import config from '../../../astro.config.mjs';
export default {
  ...config,
  outDir: fileURLToPath(new URL('../../../dist/csp-fixture/', import.meta.url)),
  devToolbar: { enabled: false },
  vite: {
    ...config.vite,
    resolve: { alias: [{ find: /^(?:\.\.\/|\.\/)+(?:lib\/)?auth$/, replacement: fileURLToPath(new URL('./auth.ts', import.meta.url)) }] },
  },
};
