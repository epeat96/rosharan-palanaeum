import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const workspace = fileURLToPath(new URL('../../../', import.meta.url));
const parent = process.env.PAYOUT_PARENT_SOURCE || resolve(workspace, 'src/components/WarReport.tsx');
const summary = resolve(workspace, 'src/components/war/WarReportSummary.tsx');

// Use the actual sibling-owned parent, with this worker's actual Summary/Panel.
// Neither source file is copied or modified; the fixture-only Vite join is explicit.
export default defineConfig({
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: {
    resolve: { dedupe: ['react', 'react-dom'] },
    server: { fs: { allow: [workspace, dirname(parent), resolve(dirname(parent), '..')] } },
    plugins: [tailwindcss(), {
      name: 'payout-parent-fixture',
      resolveId(id) { if (id === 'payout-fixture-parent') return parent; },
      transform(code, id) {
        if (id === parent) return code.replace(/(['"])\.\/war\/WarReportSummary\1/g, JSON.stringify(summary));
      },
    }],
  },
});
