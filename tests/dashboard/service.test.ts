import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDashboardService, createDashboardHandler, DashboardSourceError } from '../../src/lib/dashboard-service';
import { loadDashboardRoster } from '../../src/lib/dashboard-upstream';

const auth = { id: 101, name: 'Fixture member', factionId: 55523, position: 'Member' };
const member = (status: string, action: string) => ({ status: { state: status }, last_action: { status: action } });
function fixture() {
  let now = 1_800_000_000_000, calls = 0, failure: Error | null = null;
  let payload: unknown = { members: [member('Okay', 'Online'), member('Hospital', 'Offline'), member('Okay', 'Idle')] };
  const service = createDashboardService({ now: () => now, loadRoster: async (factionId: number, key: string) => {
    assert.equal(factionId, 55523); assert.match(key, /^synthetic/); calls++;
    if (failure) throw failure; return payload;
  }});
  return { service, get calls() { return calls; }, advance(ms: number) { now += ms; }, fail(e: Error) { failure = e; }, payload(p: unknown) { payload = p; } };
}

test('current-faction counts expose source/time and keep real zeros', async () => {
  const f = fixture();
  assert.deepEqual(await f.service.read(auth, 'synthetic-key'), {
    state: 'fresh', source: 'Torn v2 faction/55523/members', updatedAt: 1_800_000_000_000,
    counts: { members: 3, online: 1, hospitalized: 1 }, retryAt: 1_800_000_060_000,
  });
  f.advance(60_001); f.payload({ members: [] });
  assert.deepEqual((await f.service.read(auth, 'synthetic-key')).counts, { members: 0, online: 0, hospitalized: 0 });
});

test('cache coalesces reads, honors TTL/backoff and isolates replacement keys and principals', async () => {
  const f = fixture();
  await Promise.all(Array.from({ length: 20 }, () => f.service.read(auth, 'synthetic-key')));
  assert.equal(f.calls, 1);
  f.advance(59_999); await f.service.read(auth, 'synthetic-key'); assert.equal(f.calls, 1);
  f.advance(2); await f.service.read(auth, 'synthetic-key'); assert.equal(f.calls, 2);
  await f.service.read(auth, 'synthetic-replacement');
  await f.service.read({ ...auth, id: 102 }, 'synthetic-key'); assert.equal(f.calls, 4);
});

test('transient failures preserve dated stale counts, back off, then expire them', async () => {
  const f = fixture(); await f.service.read(auth, 'synthetic-key');
  f.advance(60_001); f.fail(new Error('secret URL must never escape'));
  const stale = await f.service.read(auth, 'synthetic-key');
  assert.equal(stale.state, 'stale'); assert.equal(stale.updatedAt, 1_800_000_000_000);
  assert.equal(stale.counts?.members, 3); assert.equal(JSON.stringify(stale).includes('secret'), false);
  await f.service.read(auth, 'synthetic-key'); assert.equal(f.calls, 2);
  f.advance(900_001);
  const expired = await f.service.read(auth, 'synthetic-key');
  assert.equal(expired.state, 'unavailable'); assert.equal(expired.counts, null); assert.equal(expired.updatedAt, null);
});

test('permission loss never serves stale counts and missing credentials never reuse cache', async () => {
  const f = fixture(); await f.service.read(auth, 'synthetic-key'); f.advance(60_001);
  f.fail(new DashboardSourceError('permission'));
  assert.equal((await f.service.read(auth, 'synthetic-key')).state, 'permission');
  f.advance(60_001); f.fail(new Error('outage'));
  assert.equal((await f.service.read(auth, 'synthetic-key')).counts, null);
  const reconnect = await f.service.read(auth, null);
  assert.equal(reconnect.state, 'reconnect'); assert.equal(reconnect.counts, null);
});

for (const [status, state] of [[401, 'reconnect'], [403, 'permission']] as const) {
  for (const [format, body] of [['empty', ''], ['HTML', '<html><body>Access denied</body></html>']] as const) {
    test(`${format} HTTP ${status} clears a populated snapshot and backs off in ${state} state`, async () => {
      let now = 1_800_000_000_000, calls = 0;
      const service = createDashboardService({ now: () => now, loadRoster: (factionId, key) =>
        loadDashboardRoster(factionId, key, async () => ++calls === 1
          ? Response.json({ members: [member('Hospital', 'Online')] })
          : new Response(body, { status })) });
      const fresh = await service.read(auth, 'synthetic-key');
      assert.equal(fresh.state, 'fresh');
      assert.deepEqual(fresh.counts, { members: 1, online: 1, hospitalized: 1 });
      assert.equal(fresh.updatedAt, 1_800_000_000_000);

      now += 60_001;
      const denied = await service.read(auth, 'synthetic-key');
      assert.equal(denied.state, state);
      assert.equal(denied.counts, null);
      assert.equal(denied.updatedAt, null);
      assert.equal(denied.retryAt, 1_800_000_120_001);
      assert.deepEqual(await service.read(auth, 'synthetic-key'), denied);
      assert.equal(calls, 2);
    });
  }
}

test('malformed roster is unavailable, never invented zeros; cache evicts oldest entries', async () => {
  const f = fixture(); f.payload({ members: [{ status: {}, last_action: {} }] });
  assert.equal((await f.service.read(auth, 'synthetic-key')).state, 'unavailable');
  f.payload({ members: [] });
  for (let id = 102; id < 360; id++) await f.service.read({ ...auth, id }, 'synthetic-key');
  const before = f.calls; await f.service.read(auth, 'synthetic-key'); assert.equal(f.calls, before + 1);
});

test('handler authenticates before credential/DB access and rejects non-family/query scope', async () => {
  let downstream = 0;
  const handler = createDashboardHandler({ authenticate: async () => null, credential: async () => { downstream++; return 'synthetic'; },
    roster: async () => { downstream++; throw new Error(); }, library: async () => { downstream++; throw new Error(); } });
  const response = await handler(new Request('https://fixture/api/dashboard', { headers: { 'X-Torn-ApiKey': 'ignored', 'X-Faction-Id': '53765' } }));
  assert.equal(response.status, 401); assert.equal(downstream, 0);
  assert.match(response.headers.get('Cache-Control')!, /no-store/);
  const forbidden = createDashboardHandler({ authenticate: async () => ({ ...auth, factionId: 999 }), credential: async () => { downstream++; return null; }, roster: async () => { throw new Error(); }, library: async () => { throw new Error(); } });
  assert.equal((await forbidden(new Request('https://fixture/api/dashboard'))).status, 403);
  assert.equal((await handler(new Request('https://fixture/api/dashboard?factionId=53765'))).status, 400); assert.equal(downstream, 0);
});

test('cookie-only handler scopes library and preserves useful actions independently of roster failures', async () => {
  const handler = createDashboardHandler({ authenticate: async request => request.headers.has('cookie') ? auth : null,
    credential: async request => { assert.equal(request.headers.get('X-Torn-ApiKey'), null); return null; },
    roster: async (user, key) => { assert.equal(user.factionId, 55523); assert.equal(key, null); return { state: 'reconnect', source: 'Torn v2 faction/55523/members', counts: null, updatedAt: null, retryAt: null }; },
    library: async user => { assert.equal(user.factionId, 55523); return { reports: [{ id: '590aa45e-4c63-4e3f-a058-89b3f63053f2', name: 'Fixture report', createdAt: 1_800_000_000, updatedAt: 1_800_000_000_000 }], guides: [{ slug: 'war-guide', title: 'War guide', updatedAt: 1_800_000_000_000 }] }; } });
  const response = await handler(new Request('https://fixture/api/dashboard', { headers: { cookie: 'session=synthetic' } }));
  assert.equal(response.status, 200);
  const data = await response.json(); assert.equal(data.faction.id, 55523); assert.equal(data.roster.state, 'reconnect');
  assert.equal(data.library.state, 'ready'); assert.equal(data.library.reports[0].name, 'Fixture report');
});

test('inbound/session throttling retains 429 and retry recovery instead of becoming an outage', async () => {
  const { RequestLimitError } = await import('../../src/lib/request-limits');
  const handler = createDashboardHandler({ authenticate: async () => { throw new RequestLimitError(45); }, credential: async () => null,
    roster: async () => { throw new Error(); }, library: async () => { throw new Error(); } });
  const response = await handler(new Request('https://fixture/api/dashboard'));
  assert.equal(response.status, 429); assert.equal(response.headers.get('Retry-After'), '45');
});

test('library failure is explicitly unavailable, while empty successful library remains ready', async () => {
  const dependencies = { authenticate: async () => auth, credential: async () => null,
    roster: async () => ({ state: 'reconnect' as const, source: 'fixture', counts: null, updatedAt: null, retryAt: null }) };
  const failed = createDashboardHandler({ ...dependencies, library: async () => { throw new Error('sensitive database error'); } });
  const empty = createDashboardHandler({ ...dependencies, library: async () => ({ reports: [], guides: [] }) });
  const a = await (await failed(new Request('https://fixture/api/dashboard'))).json();
  const b = await (await empty(new Request('https://fixture/api/dashboard'))).json();
  assert.equal(a.library.state, 'unavailable'); assert.equal(b.library.state, 'ready');
  assert.equal(JSON.stringify(a).includes('sensitive'), false);
});

test('concurrent cold requests cannot create unbounded upstream work', async () => {
  let calls = 0, release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const service = createDashboardService({ loadRoster: async () => { calls++; await gate; return { members: [] }; } });
  const pending = Array.from({ length: 20 }, (_, i) => service.read({ ...auth, id: i + 1 }, 'synthetic-key'));
  await Promise.resolve(); assert.equal(calls, 16); release();
  const results = await Promise.all(pending);
  assert.equal(results.filter(r => r.state === 'fresh').length, 16);
  assert.equal(results.filter(r => r.state === 'unavailable').length, 4);
});
