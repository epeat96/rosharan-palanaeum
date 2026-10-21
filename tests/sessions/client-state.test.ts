import test from 'node:test';
import assert from 'node:assert/strict';
import { createClientSessionStore } from '../../src/lib/client-session-store';
const user = {id:123,name:'Archivist',factionId:55523,position:'Leader',hasCredential:true,can_edit_guides:true,can_manage_reports:true,can_manage_payouts:true,can_manage_permissions:true};
test('session derives identity and capabilities from verified cookie response, no storage dependency', async () => {
  const store = createClientSessionStore({load:async()=>Response.json(user),logout:async()=>Response.json({success:true}),clearLocal(){},notify(){}});
  assert.equal((await store.refresh()).user?.name,'Archivist');
  store.invalidate('denied'); assert.equal(store.getSnapshot().user,null);
  assert.equal(store.getSnapshot().reason,'denied');
});
test('failed logout clears local caches and permissions but truthfully reports server-session uncertainty', async () => {
  let cleared=0; const events: string[]=[];
  const store = createClientSessionStore({load:async()=>Response.json(user),logout:async()=>{throw new Error('offline');},clearLocal(){cleared++;},notify(reason){events.push(reason);}});
  await store.refresh(); const result=await store.logout();
  assert.equal(result.success,false);assert.equal(result.isCurrent(),true);assert.equal(cleared,1);assert.deepEqual(events,['logout']);
  assert.equal(store.getSnapshot().status,'unavailable');assert.equal(store.getSnapshot().user,null);
});
test('HTTP logout failure also remains retryable and successful logout changes verified session to anonymous', async () => {
  let status=503;
  const store=createClientSessionStore({load:async()=>Response.json(user),logout:async()=>Response.json({}, {status}),clearLocal(){},notify(){}});
  assert.equal((await store.logout()).success,false);status=200;
  assert.equal((await store.logout()).success,true);assert.equal(store.getSnapshot().status,'anonymous');
});
test('expired/denied refresh clears stale capability and malformed server data cannot grant permissions', async () => {
  let response=Response.json(user);
  const store=createClientSessionStore({load:async()=>response,logout:async()=>Response.json({}),clearLocal(){},notify(){}});
  await store.refresh();response=Response.json({}, {status:401});assert.equal((await store.refresh()).reason,'expired');
  response=Response.json({...user,id:'123'});assert.equal((await store.refresh()).user,null);
});
test('late cookie fetch cannot restore permissions after logout or unauthorized invalidation', async () => {
  let release!: (value:Response)=>void;
  const store=createClientSessionStore({load:()=>new Promise(resolve=>{release=resolve;}),logout:async()=>Response.json({}),clearLocal(){},notify(){}});
  const pending=store.refresh();store.invalidate('denied');release(Response.json(user));await pending;
  assert.equal(store.getSnapshot().user,null);assert.equal(store.getSnapshot().reason,'denied');
});

test('cross-tab logout notification occurs after server revocation settles', async () => {
  const order:string[]=[];let finish!:(value:Response)=>void;
  const store=createClientSessionStore({load:async()=>Response.json(user),logout:()=>new Promise(resolve=>{finish=resolve;order.push('request');}),clearLocal(){order.push('clear');},notify(){order.push('broadcast');}});
  const operation=store.logout();assert.deepEqual(order,['clear','request']);
  finish(Response.json({success:true}));await operation;assert.deepEqual(order,['clear','request','broadcast']);
});

test('permission changes clear cached capabilities while preserving verified identity for mounted unsaved work',async()=>{
  const store=createClientSessionStore({load:async()=>Response.json(user),logout:async()=>Response.json({}),clearLocal(){},notify(){}});
  await store.refresh();store.invalidateCapabilities();
  assert.equal(store.getSnapshot().status,'authenticated');assert.equal(store.getSnapshot().user?.id,123);
  assert.equal(store.getSnapshot().user?.can_edit_guides,false);assert.equal(store.getSnapshot().user?.can_manage_permissions,false);
});

function deferred<T>() {
  let resolve!: (value:T)=>void, reject!: (reason:unknown)=>void;
  const promise = new Promise<T>((yes,no)=>{resolve=yes;reject=no;});
  return {promise,resolve,reject};
}

test('logout completion fences a refresh started while server revocation was pending', async () => {
  const load=deferred<Response>(), revoke=deferred<Response>();
  const store=createClientSessionStore({load:()=>load.promise,logout:()=>revoke.promise,clearLocal(){},notify(){}});
  const logout=store.logout();
  const refresh=store.refresh();
  revoke.resolve(Response.json({success:true}));assert.equal((await logout).success,true);
  load.resolve(Response.json(user));await refresh;
  assert.equal(store.getSnapshot().status,'anonymous');
  assert.equal(store.getSnapshot().user,null);
  assert.equal(store.getSnapshot().reason,'logout');
});

for (const outcome of ['success','http failure','network failure'] as const) {
  for (const identity of ['another account','same account reauthenticated'] as const) {
    test(`older logout ${outcome} cannot overwrite ${identity} or broadcast stale logout`,async()=>{
      const revoke=deferred<Response>();let loaded=user,cleared=0;
      const notifications:string[]=[];
      const store=createClientSessionStore({load:async()=>Response.json(loaded),logout:()=>revoke.promise,clearLocal(){cleared++;},notify(reason){notifications.push(reason);}});
      await store.refresh();const logout=store.logout();
      loaded=identity==='another account'?{...user,id:456,name:'New Archivist'}:{...user,name:'Reauthenticated Archivist'};
      store.invalidate('switch');await store.refresh();
      if(outcome==='network failure')revoke.reject(new Error('offline'));
      else revoke.resolve(Response.json({}, {status:outcome==='success'?200:503}));
      const result=await logout;
      assert.equal(result.success,outcome==='success');assert.equal(result.isCurrent(),false);
      assert.equal(cleared,1);
      assert.equal(store.getSnapshot().status,'authenticated');
      assert.equal(store.getSnapshot().user?.name,loaded.name);
      assert.equal(store.getSnapshot().user?.can_manage_permissions,true);
      assert.deepEqual(notifications,[]);
    });
  }
}

test('older refresh finally cannot discard the pending refresh of a newer login generation',async()=>{
  const first=deferred<Response>(),second=deferred<Response>();let calls=0;
  const store=createClientSessionStore({load:()=>++calls===1?first.promise:second.promise,logout:async()=>Response.json({}),clearLocal(){},notify(){}});
  const older=store.refresh();store.invalidate('switch');const newer=store.refresh();
  first.resolve(Response.json(user));await older;
  assert.equal(store.refresh(),newer);
  second.resolve(Response.json({...user,id:456}));await newer;
  assert.equal(store.getSnapshot().user?.id,456);assert.equal(calls,2);
});

for(const initiallyVerified of [true,false]) {
  test(`logout still clears a same-account refresh that settles before revocation (initially verified: ${initiallyVerified})`,async()=>{
    const revoke=deferred<Response>();
    const store=createClientSessionStore({load:async()=>Response.json(user),logout:()=>revoke.promise,clearLocal(){},notify(){}});
    if(initiallyVerified)await store.refresh();
    const logout=store.logout();await store.refresh();
    revoke.resolve(Response.json({}));await logout;
    assert.equal(store.getSnapshot().status,'anonymous');assert.equal(store.getSnapshot().user,null);
  });
}

test('older logout preserves a new account verified by focus refresh without a login notification',async()=>{
  const revoke=deferred<Response>();let loaded=user;const events:string[]=[];
  const store=createClientSessionStore({load:async()=>Response.json(loaded),logout:()=>revoke.promise,clearLocal(){},notify(reason){events.push(reason);}});
  await store.refresh();const logout=store.logout();
  loaded={...user,id:456,name:'New Archivist'};await store.refresh();
  revoke.resolve(Response.json({}));await logout;
  assert.equal(store.getSnapshot().user?.id,456);assert.equal(store.getSnapshot().user?.can_manage_permissions,true);
  assert.deepEqual(events,[]);
});

test('logout publication cannot send a stale notification after a subscriber starts a new login',async()=>{
  const events:string[]=[];
  const store=createClientSessionStore({load:async()=>Response.json(user),logout:async()=>Response.json({}),clearLocal(){},notify(reason){events.push(reason);}});
  await store.refresh();let logoutPublications=0;
  store.subscribe(()=>{
    if(store.getSnapshot().reason==='logout' && ++logoutPublications===2)store.invalidate('switch');
  });
  await store.logout();await store.refresh();
  assert.equal(store.getSnapshot().user?.id,123);assert.deepEqual(events,[]);
});

test('logout reserves its generation before initial publication can start a same-account login',async()=>{
  const revoke=deferred<Response>();const events:string[]=[];
  const store=createClientSessionStore({load:async()=>Response.json(user),logout:()=>revoke.promise,clearLocal(){},notify(reason){events.push(reason);}});
  await store.refresh();
  store.subscribe(()=>{if(store.getSnapshot().reason==='logout')store.invalidate('switch');});
  const logout=store.logout();await store.refresh();
  revoke.resolve(Response.json({}));await logout;
  assert.equal(store.getSnapshot().user?.id,123);assert.deepEqual(events,[]);
});

test('a settled logout result loses UI ownership when a newer login starts before its consumer acts',async()=>{
  const store=createClientSessionStore({load:async()=>Response.json(user),logout:async()=>Response.json({}),clearLocal(){},notify(){}});
  const result=await store.logout();assert.equal(result.success,true);assert.equal(result.isCurrent(),true);
  store.invalidate('switch');await store.refresh();
  assert.equal(result.isCurrent(),false);assert.equal(store.getSnapshot().user?.id,123);
});
