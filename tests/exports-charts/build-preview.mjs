import { build } from 'esbuild';
import { readFile, readdir, writeFile } from 'node:fs/promises';

const assets = new URL('../../dist/client/_astro/', import.meta.url);
const cssName = (await readdir(assets)).find(name => name.startsWith('BaseLayout.') && name.endsWith('.css'));
if (!cssName) throw new Error('Run npm run build first to generate the application theme CSS.');
const css = await readFile(new URL(cssName, assets), 'utf8');
const bundle = await build({
  entryPoints: [new URL('preview.tsx', import.meta.url).pathname], bundle: true,
  write: false, format: 'iife', platform: 'browser', minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
});
const output = new URL('preview.generated.html', import.meta.url);
await writeFile(output, `<!doctype html><html lang="en" data-theme="rosharan"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Exports/charts regression preview</title><style>${css}</style></head><body class="bg-base-200 text-base-content"><div id="root"></div><script>${bundle.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script></body></html>`);
console.log(output.href);
