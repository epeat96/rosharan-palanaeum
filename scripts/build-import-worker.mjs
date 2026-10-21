import { build } from 'vite';
import { builtinModules } from 'node:module';
import { readFile } from 'node:fs/promises';
const { dependencies } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
// Vite is already the Astro build tool; no runtime compiler/dev dependency is shipped.
await build({
  configFile: false,
  define: { 'import.meta.env.PROD': 'true', 'import.meta.env.DEV': 'false' },
  build: {
    target: 'node22', outDir: process.argv[2] ?? 'dist/import-worker', emptyOutDir: true,
    lib: { entry: 'scripts/import-job-runner.ts', formats: ['es'], fileName: () => 'runner.mjs' },
    rollupOptions: { external: id => id.startsWith('node:') || builtinModules.includes(id) || Object.keys(dependencies).some(name => id === name || id.startsWith(`${name}/`)) },
    minify: false,
  },
});
