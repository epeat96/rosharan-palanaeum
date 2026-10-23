import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import { createClientSessionStore } from '../../src/lib/client-session-store';
import { warControlsUrl } from '../../src/lib/war-controls-state';
const user={id:123,name:'Archivist',factionId:55523,position:'Leader',hasCredential:true,can_edit_guides:true,can_manage_reports:true,can_manage_payouts:true,can_manage_permissions:true};

function render(name:string,store:ReturnType<typeof createClientSessionStore>) {
  const navigations:string[]=[],updates:unknown[]=[];
  const module={exports:{} as any},localRequire=createRequire(import.meta.url);
  const source=readFileSync(new URL(`../../src/components/${name}.tsx`,import.meta.url),'utf8').replaceAll('import.meta.env.BASE_URL',"'/library/'");
  const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  // Keep the real component handler, JSX and store. Replace hook scheduling with
  // setter observation, since these tests exercise async effects, not rendering.
  vm.runInNewContext(compiled,{module,exports:module.exports,
    window:{location:{assign:(url:string)=>navigations.push(url),pathname:'/library/guides',search:''}},
    require:(path:string)=>path==='react'?{useState:(initial:unknown)=>[initial,(value:unknown)=>updates.push(value)]}:
      path==='../lib/use-page-ready'?{usePageReady(){}}:
      path==='../lib/client-session'?{useSession:()=>store.getSnapshot(),logoutSession:()=>store.logout()}:
      path==='../lib/war-controls-state'?{warControlsUrl}:path==='./AuthGate'?{CredentialNotice:()=>null}:
      path==='../lib/api-client'?{apiFetch(){throw new Error('Unexpected login');}}:localRequire(path),
  });
  const tree=module.exports.default({});
  function find(node:any):any {
    if(!node || typeof node!=='object')return null;
    if(node.type==='button' && (node.props.children==='Leave'||node.props.id==='api-key-clear-btn'))return node;
    for(const child of [node.props?.children].flat(Infinity)){const result=find(child);if(result)return result;}
    return null;
  }
  return {click:()=>find(tree).props.onClick(),navigations,updates};
}

for(const name of ['UserProfile','ApiKeyManager']) {
  for(const outcome of ['current success','current failure','superseded success','superseded failure']) {
    test(`${name} logout effects belong only to ${outcome}`,async()=>{
      let release!:(value:Response)=>void,loaded=user;
      const store=createClientSessionStore({load:async()=>Response.json(loaded),logout:()=>new Promise(resolve=>{release=resolve;}),clearLocal(){},notify(){}});
      await store.refresh();const ui=render(name,store);const click=ui.click();
      if(outcome.startsWith('superseded')){loaded={...user,id:456};store.invalidate('switch');await store.refresh();}
      release(Response.json({}, {status:outcome.endsWith('success')?200:503}));await click;
      if(outcome.startsWith('superseded')){
        assert.deepEqual(ui.navigations,[]);assert.equal(ui.updates.some(value=>typeof value==='string' && value.length>0),false);
        assert.equal(store.getSnapshot().user?.id,456);
      }else if(outcome==='current failure'){
        assert.deepEqual(ui.navigations,[]);assert.ok(ui.updates.some(value=>typeof value==='string' && value.includes('server session may still be active')));
      }else if(name==='UserProfile')assert.deepEqual(ui.navigations,['/library/login']);
      else assert.ok(ui.updates.includes('Server credential deleted and session revoked.'));
    });
  }
}
