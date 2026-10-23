import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import roleConfig from '../../dev-role/fixture/astro.config.mjs';
const actual = path => fileURLToPath(new URL(`../../../src/${path}`,import.meta.url));
const local = path => fileURLToPath(new URL(path,import.meta.url));
export default {
 ...roleConfig,
 integrations:[...roleConfig.integrations, {name:'war-rank-routes',hooks:{'astro:config:setup':({injectRoute})=>{
  for(const [pattern,path] of [
   ['/war','war.astro'], ['/war/accolades','war/accolades.astro'],
   ['/api/war/report','api/war/report.ts'], ['/api/war/reports','api/war/reports/index.ts'],
   ['/api/war/reports/id/[id]','api/war/reports/id/[id]/index.ts'],
   ['/api/war/reports/id/[id]/history','api/war/reports/id/[id]/history.ts'],
   ['/api/war/import-jobs','api/war/import-jobs/index.ts'],
  ])injectRoute({pattern,entrypoint:actual(`pages/${path}`),prerender:false});
 }}}],
 vite:{...roleConfig.vite,plugins:[{
  name:'war-fixture-icons',enforce:'pre',
  resolveId(id){if(id==='virtual:astro-icon')return '\0war-fixture-icons';},
  load(id){if(id==='\0war-fixture-icons')return `export default { 'game-icons': ${readFileSync(new URL('../../../node_modules/@iconify-json/game-icons/icons.json',import.meta.url),'utf8')} }; export const config = { include: {} };`;},
 },...roleConfig.vite.plugins],resolve:{alias:[...roleConfig.vite.resolve.alias,
  {find:/^(?:\.{1,2}\/)+(?:lib\/)?report-runtime$/,replacement:local('./reports.ts')},
  {find:/^(?:\.{1,2}\/)+(?:lib\/)?import-job-api$/,replacement:local('./imports.ts')},
 ]}},
};
