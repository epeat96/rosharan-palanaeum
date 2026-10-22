import { fileURLToPath } from 'node:url';
import config from '../../../astro.config.mjs';
const actual = path => fileURLToPath(new URL(`../../../src/${path}`, import.meta.url));
const boundary = name => fileURLToPath(new URL(`./${name}.ts`, import.meta.url));
// Keep the actual route components, middleware, auth and role helper. Only the
// JWT/session and database boundaries are synthetic; no configured app data loads.
export default {
  ...config,
  base: process.env.ROLE_FIXTURE_BASE || '/',
  publicDir: fileURLToPath(new URL('../../../public/', import.meta.url)),
  outDir: process.env.ROLE_FIXTURE_OUTPUT || './dist/',
  devToolbar: { enabled: false },
  integrations: [...config.integrations, {
    name: 'isolated-role-routes',
    hooks: { 'astro:config:setup': ({ injectRoute }) => {
      for (const [pattern, entrypoint] of [
        ['/dev/roles', 'pages/dev/roles.astro'],
        ['/api/dev/role', 'pages/api/dev/role.ts'],
        ['/api/users/me', 'pages/api/users/me.ts'],
        ['/api/guides', 'pages/api/guides.ts'],
        ['/admin', 'pages/admin.astro'],
      ]) injectRoute({ pattern, entrypoint: actual(entrypoint), prerender: false });
    } },
  }],
  vite: {
    ...config.vite,
    // The fixture root differs from the application root. Include the actual
    // component tree in Tailwind's scanner without altering application CSS.
    plugins: [{
      name: 'role-fixture-tailwind-sources', enforce: 'pre',
      transform(code, id) {
        if (id === actual('styles/global.css')) return `${code}\n@source ${JSON.stringify(actual(''))};\n`;
      },
    }, ...config.vite.plugins],
    resolve: { alias: ['jwt', 'sessions', 'db'].map(name => ({
      find: new RegExp(`^(?:\\.{1,2}/)+(?:lib/)?${name}$`), replacement: boundary(name),
    })) },
    server: { fs: { allow: [fileURLToPath(new URL('../../../', import.meta.url))] } },
  },
};
