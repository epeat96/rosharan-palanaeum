import test, {beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import { PgDialect } from 'drizzle-orm/pg-core';

process.env.NODE_ENV = 'development';
process.env.DATABASE_URL = 'postgresql://dummy:dummy@127.0.0.1:1/disposable';
process.env.JWT_SECRET = 'authorization-test-only-secret-never-use-in-production';
const { unitSessionToken: signJwt } = await import('../helpers/session-fixture');
const { db } = await import('../../src/lib/db');
const live = await import('../../src/pages/api/war/report');
const list = await import('../../src/pages/api/war/reports/index');
const named = await import('../../src/pages/api/war/reports/[name]');
const admin = await import('../../src/pages/api/admin/users');
const guides = await import('../../src/pages/api/guides');
const me = await import('../../src/pages/api/users/me');
const initDb = await import('../../src/pages/api/war/init-db');
const dialect = new PgDialect();
const {reportStore,snapshotSecret}=await import('../../src/lib/report-runtime');
const {generateSnapshot,sealSnapshot,ReportError}=await import('../../src/lib/report-snapshot');
beforeEach(t=>{if(!('mock' in t))throw new Error('Expected a test context');t.mock.method(globalThis,'fetch',async(input:any)=>Response.json(new URL(String(input)).pathname==='/v2/user'?{profile:{id:123},faction:{id:55523}}:{members:[{id:123,name:'Test',position:'Member'}]}));});
async function snapshotToken(factionId=55523){return sealSnapshot(generateSnapshot([],[],{factionId,from:1,to:2,warId:null,outcome:'unknown',outcomeSource:'unspecified',generatedAt:1,rosterAt:1,roster:[],coverage:{status:'unknown',attacks:0,revives:0}}),snapshotSecret);}


async function request(position: string | null = 'Member', body?: unknown, factionId = 55523) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (position) headers.set('Cookie', `rosharan_jwt=${await signJwt({ id: 123, name: 'Test', factionId, position })}`);
  return new Request('https://example.test/api/war/report?from=1&to=2', {
    method: body === undefined ? 'GET' : 'POST', headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function call(handler: any, req: Request, params = {}) { return handler({ request: req, params }); }
function forbidDatabase(t: any) {
  for(const name of ['save','load','list','archive','history'] as const)t.mock.method(reportStore,name,async()=>{throw new Error('SQL SECRET connection=postgres://secret');});
  for (const method of ['select', 'insert', 'delete'] as const) {
    t.mock.method(db, method, () => { throw new Error('SQL SECRET connection=postgres://secret'); });
  }
}

test('anonymous live reports reject before database access', async t => {
  forbidDatabase(t);
  assert.equal((await call(live.GET, await request(null))).status, 401);
});

test('invalid and oversized live report windows reject before database access', async t => {
  forbidDatabase(t);
  const authenticated = await request('Commander');
  for (const query of ['from=1junk&to=2', 'from=0&to=2678401', 'from=3&to=2', 'from=1']) {
    const req = new Request(`https://example.test/api/war/report?${query}`, { headers: authenticated.headers });
    assert.equal((await call(live.GET, req)).status, 400);
  }
});

test('ordinary members cannot save/delete reports or administer permissions', async t => {
  forbidDatabase(t);
  for (const [handler, body, params] of [
    [list.POST, { name: 'same-name', data: {} }, {}],
    [named.DELETE, undefined, { name: 'same-name' }],
    [admin.GET, undefined, {}],
    [admin.POST, { userId: 456, can_edit_guides: true }, {}],
  ] as const) {
    const response = await call(handler, await request('Member', body), params);
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  }
});

test('live report SQL includes session faction and time predicates', async t => {
  const queries: { sql: string; params: unknown[] }[] = [];
  t.mock.method(db, 'select', () => ({ from: () => ({ where: (predicate: any) => {
    queries.push(dialect.sqlToQuery(predicate));
    return { orderBy: () => ({limit:async()=>[]}) };
  } }) }) as any);
  assert.equal((await call(live.GET, await request('Commander'))).status, 200);
  assert.equal(queries.length, 2);
  assert.match(queries[0].sql, /attacker_faction_id.*or.*defender_faction_id/);
  assert.deepEqual(queries[0].params, [1, 2, 55523, 55523]);
  assert.match(queries[1].sql, /reviver_faction_id/);
  assert.deepEqual(queries[1].params, [1, 2, 55523]);
});

test('same-name saved reports resolve by the verified session faction', async t => {
 const seen:number[]=[];t.mock.method(reportStore,'load',async(factionId:number,name:string,_revision?:number,byName?:boolean)=>{seen.push(factionId);assert.equal(name,'same-name');assert.equal(byName,true);return {owner:factionId};});
 for(const factionId of [55523,53765])assert.deepEqual(await(await call(named.GET,await request('Member',undefined,factionId),{name:'same-name'})).json(),{owner:factionId});
 assert.deepEqual(seen,[55523,53765]);
});

test('database errors are sanitized JSON with private caching and a correlation ID', async t => {
  forbidDatabase(t);
  for (const handler of [live.GET, list.GET, named.GET, me.GET, admin.GET]) {
    const response = await call(handler, await request(handler === me.GET ? 'Member' : 'Leader'), { name: 'report' });
    assert.equal(response.status, 500);
    assert.match(response.headers.get('Content-Type') ?? '', /application\/json/);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    const body = await response.json();
    assert.equal(body.error, 'Unable to complete request');
    assert.equal(body.requestId, response.headers.get('X-Request-Id'));
    assert.doesNotMatch(JSON.stringify(body), /SQL|SECRET|postgres|secret/);
  }
});

test('guide delegation must match the current faction', async t => {
  t.mock.method(db, 'select', () => ({ from: () => ({ where: () => ({
    limit: async () => [{ id: 123, faction_id: 53765, can_edit_guides: true }],
    then: (resolve: any) => resolve([{ id: 123, faction_id: 53765, can_edit_guides: true }]),
  }) }) }) as any);
  t.mock.method(db, 'insert', () => { throw new Error('Must not write'); });
  assert.equal((await call(guides.POST, await request('Member', { slug: 'guide', title: 'title', description: 'description', content: 'content' }))).status, 403);
});

test('admin rejects invalid target shapes before querying or writing', async t => {
  forbidDatabase(t);
  const response = await call(admin.POST, await request('Leader', { userId: '456', faction_id: 55523, name: 'Fake', can_edit_guides: 'true' }));
  assert.equal(response.status, 400);
});

test('report save requires explicit signed snapshot operation before storage', async t => {
 forbidDatabase(t);
 for(const body of [{name:'same-name',data:{}},{name:'same-name',overwrite:true,data:{}},{name:'same-name',snapshotToken:await snapshotToken()}])assert.equal((await call(list.POST,await request('Leader',body))).status,400);
});

test('replacement requires a positive expected revision before storage', async t => {
 forbidDatabase(t);
 const response=await call(list.POST,await request('Leader',{name:'same-name',operation:'replace',id:'4d15de23-0bd4-4a4d-981c-71f2ba45d2f2',expectedRevision:0,snapshotToken:await snapshotToken()}));
 assert.equal(response.status,400);
});

test('duplicate create preserves structured conflict identity for explicit review', async t => {
 const existing={id:'4d15de23-0bd4-4a4d-981c-71f2ba45d2f2',name:'same-name',revision:2};
 t.mock.method(reportStore,'save',async()=>{throw new ReportError(409,'Report already exists',existing);});
 const response=await call(list.POST,await request('Leader',{name:'same-name',operation:'create',snapshotToken:await snapshotToken()}));
 assert.equal(response.status,409);assert.deepEqual((await response.json()).existing,existing);
});

test('admin derives target name/faction from server roster, ignoring body association', async t => {
  t.mock.method(globalThis, 'fetch', async (url: any) => new Response(JSON.stringify({
    ...(new URL(String(url)).pathname === '/v2/user' ? { profile: { id: 123 }, faction: { id: 55523 } } : {}),
    members: String(url).includes('/53765/') ? [{ id: 456, name: 'Trusted Vanguard' }] : [],
  }), { headers: { 'Content-Type': 'application/json' } }));
  let inserted: any;
  t.mock.method(db, 'insert', () => ({ values: (values: any) => {
    inserted = values;
    return { onConflictDoUpdate: async () => {} };
  } }) as any);
  const req = await request('Leader', { userId: 456, faction_id: 99999, name: 'Forged identity', can_edit_guides: true });
  req.headers.set('X-Torn-ApiKey', 'dummy-admin-key-for-test');
  assert.equal((await call(admin.POST, req)).status, 200);
  assert.deepEqual(inserted, { id: 456, name: 'Trusted Vanguard', faction_id: 53765, can_edit_guides: true });
});

test('admin does not invent an absent target and fails closed on unavailable rosters', async t => {
  t.mock.method(db, 'insert', () => { throw new Error('Must not insert'); });
  const upstream = t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => new Response(JSON.stringify(
    new URL(String(input)).pathname === '/v2/user' ? { profile: { id: 123 }, faction: { id: 55523 } } : { members: [] })));
  const req = await request('Leader', { userId: 456, name: 'Forged', faction_id: 55523, can_edit_guides: true });
  req.headers.set('X-Torn-ApiKey', 'dummy-admin-key-for-test');
  assert.equal((await call(admin.POST, req.clone())).status, 403);
  upstream.mock.mockImplementation(async () => new Response(JSON.stringify({ error: { error: 'Unreachable' } }), { status: 503 }));
  assert.equal((await call(admin.POST, req)).status, 502);
});

test('live roster enrichment rejects an API key belonging to another user or faction', async t => {
  forbidDatabase(t);
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ profile: { id: 999 }, faction: { id: 55523 } })));
  const req = await request('Commander');
  req.headers.set('X-Torn-ApiKey', 'dummy-other-owner-key-for-test');
  assert.equal((await call(live.GET, req)).status, 403);
});

test('live report fresh credential proof rejects revoked keys without reaching SQL', async t => {
  forbidDatabase(t);
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ error: { error: 'Invalid key' } })));
  const req = await request('Commander');
  req.headers.set('X-Torn-ApiKey', 'dummy-revoked-key');
  const response = await call(live.GET, req);
  assert.equal(response.status, 401);
  assert.doesNotMatch(await response.text(), /SQL|SECRET|dummy-revoked-key/);
});

test('live report rejects malformed upstream identity proof without reaching SQL', async t => {
  forbidDatabase(t);
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ profile: { id: '123' }, faction: { id: 55523 } })));
  const req = await request('Commander');
  req.headers.set('X-Torn-ApiKey', 'dummy-malformed-key');
  assert.equal((await call(live.GET, req)).status, 502);
});

test('HTTP initialization is retired for every method without touching the database', async t => {
  forbidDatabase(t);
  for (const method of ['GET', 'POST', 'DELETE']) {
    const response = await call(initDb.ALL, new Request('https://example.test/api/war/init-db', { method }));
    assert.equal(response.status, 410);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  }
});

test('leadership saves signed snapshots and archives only within its session faction', async t => {
 const report={id:'4d15de23-0bd4-4a4d-981c-71f2ba45d2f2',name:'new-report',revision:1};
 t.mock.method(reportStore,'save',async(actor:any,input:any)=>{assert.equal(actor.factionId,53765);assert.equal(input.snapshot.meta.ourFactionId,53765);assert.equal(input.operation,'create');return report;});
 t.mock.method(reportStore,'load',async(factionId:number,name:string)=>{assert.equal(factionId,53765);assert.equal(name,'new-report');return {report};});
 t.mock.method(reportStore,'archive',async(actor:any,id:string,revision:number,archive:boolean)=>{assert.equal(actor.factionId,53765);assert.equal(id,report.id);assert.equal(revision,1);assert.equal(archive,true);return {...report,revision:2};});
 assert.equal((await call(list.POST,await request('Co-leader',{name:'new-report',operation:'create',snapshotToken:await snapshotToken(53765)},53765))).status,200);
 const req=await request('Co-leader',undefined,53765);const deletion=new Request(req.url+'&expectedRevision=1',{headers:req.headers,method:'DELETE'});
 assert.equal((await call(named.DELETE,deletion,{name:'new-report'})).status,200);
});

test('report save cannot inject payout state through the general report endpoint', async t => {
  forbidDatabase(t);
  assert.equal((await call(list.POST, await request('Leader', { name: 'report', data: { payout: { budget: 1 } } }))).status, 400);
});

test('members cannot bypass authorization with invalid mutation JSON', async t => {
  forbidDatabase(t);
  const req = await request();
  const malformed = new Request(req.url, { method: 'POST', headers: req.headers, body: '{' });
  assert.equal((await call(list.POST, malformed)).status, 403);
});
