import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { setImmediate } from 'node:timers/promises';
import { createClientSessionStore } from '../../src/lib/client-session-store';

// Execute the actual index client script with the actual verified session store;
// only DOM and network are replaced. Legacy browser storage is never authority.
function mount(blocked: boolean) {
  const hidden = [new Set(['hidden']), new Set(['hidden'])];
  let allowed=true, networkFailure=false;
  const user=()=>({id:7,name:'Synthetic editor',factionId:55523,position:'Member',hasCredential:true,can_edit_guides:allowed,can_manage_reports:false,can_manage_payouts:false,can_manage_permissions:false});
  const store=createClientSessionStore({load:async()=>{if(networkFailure)throw new TypeError('Synthetic offline');return Response.json(user());},logout:async()=>Response.json({ok:true}),clearLocal(){},notify(){}});
  const script=readFileSync(new URL('../../src/pages/index.astro',import.meta.url),'utf8').match(/<script>([\s\S]*?)<\/script>/)![1];
  const compiled=ts.transpileModule(script,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  const exports={};
  vm.runInNewContext(compiled,{exports,document:{querySelectorAll:()=>hidden.map(classes=>({classList:{remove:(name:string)=>classes.delete(name),add:(name:string)=>classes.add(name),toggle:(name:string,force:boolean)=>force?classes.add(name):classes.delete(name)}}))},localStorage:{getItem(){if(blocked)throw new DOMException('Storage denied','SecurityError');return null;}},window:{addEventListener(){}},require(id:string){assert.equal(id,'../lib/client-session');return {getSessionSnapshot:store.getSnapshot,subscribeSession:store.subscribe,refreshSession:store.refresh};}});
  return {store,hidden,allow(value:boolean){allowed=value;},fail(){networkFailure=true;}};
}
for(const blocked of [false,true])test(`library Edit links follow verified capability through refresh, demotion, logout and errors (storage blocked=${blocked})`,async()=>{
  const h=mount(blocked);await setImmediate();
  assert.ok(h.hidden.every(classes=>!classes.has('hidden')),'verified editor receives library Edit actions without a legacy flag');
  h.store.invalidateCapabilities();assert.ok(h.hidden.every(classes=>classes.has('hidden')),'permission invalidation immediately hides stale actions');
  h.allow(false);await h.store.refresh();assert.ok(h.hidden.every(classes=>classes.has('hidden')));
  h.allow(true);await h.store.refresh();assert.ok(h.hidden.every(classes=>!classes.has('hidden')));
  h.store.invalidate('switch');assert.ok(h.hidden.every(classes=>classes.has('hidden')));
  await h.store.refresh();assert.ok(h.hidden.every(classes=>!classes.has('hidden')));
  h.fail();await h.store.refresh();assert.ok(h.hidden.every(classes=>classes.has('hidden')));
  await h.store.logout();assert.ok(h.hidden.every(classes=>classes.has('hidden')));
});
