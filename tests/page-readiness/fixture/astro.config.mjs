import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import node from '@astrojs/node';
import tailwindcss from '@tailwindcss/vite';
import icon from 'astro-icon';
import { cspConfiguration } from '../../../src/lib/csp-policy.mjs';
import { fileURLToPath } from 'node:url';
import { readFileSync, existsSync } from 'node:fs';
const workspace = fileURLToPath(new URL('../../../', import.meta.url));
const fixture = fileURLToPath(new URL('./', import.meta.url));
// Actual pages/shell/styles, with only auth/storage boundaries replaced. This
// fixture never loads app middleware, a real session repository, DB, or upstream.
export default defineConfig({
  security: { csp: cspConfiguration },
  base: process.env.READINESS_BASE || '/', output: 'server', adapter: node({ mode: 'standalone' }),
  integrations: [react(), icon()], devToolbar: { enabled: false },
  vite: { resolve: { dedupe: ['react', 'react-dom'] }, plugins: [tailwindcss(), {
    name: 'isolated-readiness-pages', enforce: 'pre',
    resolveId(id, importer) {
      if (id === 'virtual:astro-icon') return '\0fixture-icons';
      if (importer && (/\/src\/(layouts|pages)\//.test(importer) || importer.endsWith('/src/components/DevRoleNotice.astro')) && /\/lib\/auth$/.test(id)) return `${fixture}auth.ts`;
      if (importer && /\/src\/pages\//.test(importer) && /\/lib\/db$/.test(id)) return `${fixture}database.ts`;
      if (importer?.endsWith('/src/pages/war/accolades.astro') && /\/lib\/report-runtime$/.test(id)) return `${fixture}reports.ts`;
    },
    load(id) {
      if (id === '\0fixture-icons') return `export default { 'game-icons': ${readFileSync(new URL('../../../node_modules/@iconify-json/game-icons/icons.json', import.meta.url), 'utf8')} }; export const config = { include: {} };`;
      if (!id.endsWith('.astro')) return;
      const isFixturePage = id.startsWith(`${fixture}src/pages/`);
      const isShell = id === `${workspace}src/layouts/BaseLayout.astro`;
      if (!isFixturePage && !isShell) return;
      const original = isFixturePage ? `${workspace}src/pages/${id.slice(`${fixture}src/pages/`.length)}` : id;
      if (!existsSync(original)) return;
      let source = readFileSync(original, 'utf8').replace('---', `---\nimport '${fixture}theme.css';`);
      if (!source.includes('PageLoading.astro') && existsSync(`${workspace}src/components/loading/PageLoading.astro`) && (isShell || original.endsWith('/src/pages/login.astro'))) {
        source = source.replace('---', `---\nimport PageLoading from '${workspace}src/components/loading/PageLoading.astro';`);
        if (isShell) source = source.replace('<slot />', '<PageLoading pathname={Astro.url.pathname} base={import.meta.env.BASE_URL}><slot /></PageLoading>');
        else source = source.replace('<AuthGate returnTo={returnTo} client:load />', '<PageLoading pathname={Astro.url.pathname} base={import.meta.env.BASE_URL}><AuthGate returnTo={returnTo} client:load /></PageLoading>');
      }
      return source.replace(/((?:from\s+|import\s*)['"])(\.\.?\/[^'"]+)(['"])/g, (_, before, path, after) => `${before}${new URL(path, `file://${original}`).pathname}${after}`);
    },
  }] },
});
