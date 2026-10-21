import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
const root=fileURLToPath(new URL('../mobile-design/fixture/',import.meta.url));
const cli=fileURLToPath(new URL('../../node_modules/astro/bin/astro.mjs',import.meta.url));
const port=Number(process.env.CI_SMOKE_PORT||'4514')+1;
if(!Number.isInteger(port)||port<=1024||port>=65536)throw new Error('Invalid mobile fixture port');
const base=(process.env.BASE_PATH||'/').replace(/\/$/,'');
if(base&&!/^\/[\w-]+$/.test(base))throw new Error('Invalid mobile fixture base');
const env={...process.env,NODE_ENV:'development',MOBILE_BASE_PATH:base||'/',MOBILE_BASE_URL:`http://127.0.0.1:${port}${base}`};
for(const name of ['MOBILE_SESSION_SOURCE','MOBILE_ADMIN_SOURCE','MOBILE_PEER_ROOTS'])delete env[name];
// Refuse to take over an existing fixture, including an unverified stale lock.
if(existsSync(new URL('../mobile-design/fixture/.astro/dev.json',import.meta.url)))throw new Error('Mobile fixture already has a server lock');
let attempted=false;
try{
 attempted=true;
 // Astro has its own 30s readiness deadline; allow it to finish child cleanup.
 const result=spawnSync(process.execPath,[cli,'dev','--root',root,'--host','127.0.0.1','--port',String(port),'--background'],{env,encoding:'utf8',timeout:45000});
 if(result.status!==0)throw new Error('Mobile fixture background start failed');
 const tests=spawnSync(process.execPath,['--test','tests/mobile-design/browser.test.mjs'],{env,stdio:'inherit',timeout:180000});
 process.exitCode=tests.status??1;
}finally{
 if(attempted){
  spawnSync(process.execPath,[cli,'dev','status','--root',root],{env,encoding:'utf8',timeout:10000});
  if(process.exitCode)spawnSync(process.execPath,[cli,'dev','logs','--root',root],{env,stdio:'inherit',timeout:10000});
  const stop=spawnSync(process.execPath,[cli,'dev','stop','--root',root],{env,encoding:'utf8',timeout:30000});
  if(stop.status!==0){console.error('Mobile fixture background stop failed');process.exitCode=1;}
 }
}
