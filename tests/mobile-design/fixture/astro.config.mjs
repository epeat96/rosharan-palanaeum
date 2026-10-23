import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';
const workspace = fileURLToPath(new URL('../../../', import.meta.url));
export default defineConfig({
  base: process.env.MOBILE_BASE_PATH || '/',
  integrations: [react()], devToolbar: { enabled: false },
  vite: { resolve: { dedupe: ['react', 'react-dom'] }, server: { fs: { allow: [workspace, realpathSync(`${workspace}/node_modules`), ...(process.env.MOBILE_PEER_ROOTS || '').split(',').filter(Boolean)] } }, plugins: [tailwindcss(), {
    name: 'synthetic-shell-auth', enforce: 'pre',
    resolveId(id, importer) {
      if (id === '../lib/auth' && (importer?.endsWith('/src/layouts/BaseLayout.astro') || importer?.endsWith('/src/pages/login.astro') || importer?.endsWith('/src/components/DevRoleNotice.astro'))) return fileURLToPath(new URL('./auth.ts', import.meta.url));
      if (id.endsWith('/lib/roster-view-state') && process.env.MOBILE_ADMIN_SOURCE) return process.env.MOBILE_ADMIN_SOURCE.replace('/components/AdminPanel.tsx', '/lib/roster-view-state.tsx');
      if (id.endsWith('/AdminPanel') && process.env.MOBILE_ADMIN_SOURCE) return process.env.MOBILE_ADMIN_SOURCE;
      if (/\/AuthGate(?:\.tsx)?$/.test(id) && process.env.MOBILE_SESSION_SOURCE) return `${process.env.MOBILE_SESSION_SOURCE}/components/AuthGate.tsx`;
      if (/\/UserProfile(?:\.tsx)?$/.test(id) && process.env.MOBILE_SESSION_SOURCE) return `${process.env.MOBILE_SESSION_SOURCE}/components/UserProfile.tsx`;
      if (['../lib/client-session', '../lib/return-target'].includes(id) && process.env.MOBILE_SESSION_SOURCE) return `${process.env.MOBILE_SESSION_SOURCE}/${id.slice(3)}.ts`;
      if (id.endsWith('/ui/Icon')) return `${workspace}/src/components/ui/Icon.tsx`;
    },
  }] },
});
