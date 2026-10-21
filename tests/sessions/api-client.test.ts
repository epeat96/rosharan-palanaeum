import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

const user={id:123,name:'Archivist',factionId:55523,position:'Leader',hasCredential:true,can_edit_guides:true,can_manage_reports:true,can_manage_payouts:true,can_manage_permissions:true};
function deferred<T>() {
  let resolve!: (value:T)=>void;
  const promise=new Promise<T>(yes=>{resolve=yes;});
  return {promise,resolve};
}
// Run the real API client, browser session adapter and store together. Only browser
// events/storage and HTTP transport are replaced; no session behavior is mocked.
function runtime(fetch: (url:string,options?:RequestInit)=>Promise<Response>) {
  const modules=new Map<string,any>();
  const localRequire=createRequire(import.meta.url);
  const storage={removeItem(){},setItem(){},length:0,key(){return null;}};
  const context=vm.createContext({Headers,fetch,console,
    window:{localStorage:storage,sessionStorage:storage,addEventListener(){},dispatchEvent(){},setInterval(){}},
    document:{visibilityState:'visible',addEventListener(){}},
    CustomEvent:class {constructor(public type:string,public options:unknown){}},
  });
  function load(name:string):any {
    if(modules.has(name))return modules.get(name).exports;
    const module={exports:{}};modules.set(name,module);
    const source=readFileSync(new URL(`../../src/lib/${name}.ts`,import.meta.url),'utf8')
      .replaceAll('import.meta.env?.BASE_URL',"'/'").replaceAll('import.meta.env.BASE_URL',"'/'");
    const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    vm.runInContext(`(function(module,exports,require){${compiled}\n})`,context)(module,module.exports,
      (path:string)=>path.startsWith('./')?load(path.slice(2)):localRequire(path));
    return module.exports;
  }
  return {session:load('client-session'),api:load('api-client')};
}

for(const status of [401,403]) {
  for(const identity of ['another account','same account reauthenticated'] as const) {
    test(`delayed ${status} from an older request cannot invalidate ${identity}`,async()=>{
      const denial=deferred<Response>();let loaded=user;
      const {session,api}=runtime(async url=>url.endsWith('/api/users/me')?Response.json(loaded):denial.promise);
      await session.refreshSession();const request=api.apiFetch('/api/private');
      loaded=identity==='another account'?{...user,id:456,name:'New Archivist'}:{...user,name:'Reauthenticated Archivist'};
      await session.notifySessionChanged('login');
      denial.resolve(Response.json({}, {status}));assert.equal((await request).status,status);
      assert.equal(session.getSessionSnapshot().status,'authenticated');
      assert.equal(session.getSessionSnapshot().user?.name,loaded.name);
      assert.equal(session.getSessionSnapshot().user?.can_manage_permissions,true);
    });
  }
  test(`current-context ${status} still clears identity and capabilities`,async()=>{
    const {session,api}=runtime(async url=>url.endsWith('/api/users/me')?Response.json(user):Response.json({}, {status}));
    await session.refreshSession();await api.apiFetch('/api/private');
    assert.equal(session.getSessionSnapshot().user,null);
    assert.equal(session.getSessionSnapshot().reason,status===401?'expired':'denied');
  });

  test(`delayed ${status} cannot clear an account newly verified by focus refresh`,async()=>{
    const denial=deferred<Response>();let loaded=user;
    const {session,api}=runtime(async url=>url.endsWith('/api/users/me')?Response.json(loaded):denial.promise);
    await session.refreshSession();const request=api.apiFetch('/api/private');
    loaded={...user,id:456,name:'New Archivist'};await session.refreshSession();
    denial.resolve(Response.json({}, {status}));await request;
    assert.equal(session.getSessionSnapshot().user?.id,456);
    assert.equal(session.getSessionSnapshot().user?.can_manage_permissions,true);
  });

  for(const event of ['logout','permissions'] as const) {
    test(`delayed ${status} cannot replace a newer ${event} outcome`,async()=>{
      const denial=deferred<Response>();let loaded=user;
      const {session,api}=runtime(async url=>url.endsWith('/api/users/me')?Response.json(loaded):url.endsWith('/api/auth/logout')?Response.json({}):denial.promise);
      await session.refreshSession();const request=api.apiFetch('/api/private');
      if(event==='logout')await session.logoutSession();
      else{
        loaded={...user,position:'Member',can_edit_guides:false,can_manage_reports:false,can_manage_payouts:false,can_manage_permissions:false};
        await session.notifySessionChanged('permissions');
      }
      denial.resolve(Response.json({}, {status}));await request;
      if(event==='logout')assert.equal(session.getSessionSnapshot().reason,'logout');
      else{
        assert.equal(session.getSessionSnapshot().status,'authenticated');
        assert.equal(session.getSessionSnapshot().user?.position,'Member');
        assert.equal(session.getSessionSnapshot().user?.can_manage_permissions,false);
      }
    });
  }
}
