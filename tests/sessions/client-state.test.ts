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
  assert.equal(result,false);assert.equal(cleared,1);assert.deepEqual(events,['logout']);
  assert.equal(store.getSnapshot().status,'unavailable');assert.equal(store.getSnapshot().user,null);
});
test('HTTP logout failure also remains retryable and successful logout changes verified session to anonymous', async () => {
  let status=503;
  const store=createClientSessionStore({load:async()=>Response.json(user),logout:async()=>Response.json({}, {status}),clearLocal(){},notify(){}});
  assert.equal(await store.logout(),false);status=200;
  assert.equal(await store.logout(),true);assert.equal(store.getSnapshot().status,'anonymous');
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
