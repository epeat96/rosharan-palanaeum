import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.NODE_ENV = 'development';
const { createImportHandler } = await import('../../src/lib/import-handler');
const { verifyImportCredential } = await import('../../src/lib/import-credential');

const auth = { id: 7, name: 'Fixture', factionId: 55523, position: 'Member' };
const response = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const request = (key = 'dummy-key', from = 1, to = 100) => new Request('https://app.test/api/war/fetch-attacks', { method: 'POST', headers: { 'X-Torn-ApiKey': key, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to }) });
const profile = (id = 7, factionId = 55523) => ({ profile: { id }, faction: { id: factionId } });
const page = (ids: number[], next: string | null = null) => ({ attacks: ids.map(id => ({ id })), _metadata: { links: { next } } });
function fixture(options: { pages?: unknown[]; identity?: unknown; failBatch?: number; maxPages?: number; maxDurationMs?: number; now?: () => number; fetchPage?: () => Promise<Response> } = {}) {
  const rows = new Set<number>();
  const urls: string[] = [];
  let batch = 0, cursor = 0;
  const handler = createImportHandler({
    endpoint: 'attacks', getAuth: async () => auth, mapRow: (row: { id: number }) => row,
    fetchApi: async (url, key) => {
      assert.equal(key, 'dummy-key');
      urls.push(url);
      assert.equal(new URL(url).searchParams.get('key'), 'dummy-key');
      if (new URL(url).pathname === '/v2/user') return response(options.identity ?? profile());
      return options.fetchPage ? options.fetchPage() : response(options.pages?.[cursor++] ?? page([1, 2]));
    },
    insertBatch: async values => {
      if (++batch === options.failBatch) throw new Error('secret SQL fixture failure');
      const inserted: { id: number }[] = [];
      for (const row of values) if (!rows.has(row.id)) { rows.add(row.id); inserted.push({ id: row.id }); }
      return inserted;
    },
    delay: async () => {}, now: options.now, maxPages: options.maxPages, maxDurationMs: options.maxDurationMs,
  });
  return { handler, rows, urls };
}

test('other key owners or factions cannot write any rows', async () => {
  for (const [identity, expectedStatus] of [[profile(8), 403], [profile(7, 53765), 403], [{ profile: { id: '7' }, faction: { id: 55523 } }, 502]] as const) {
    const f = fixture({ identity });
    const result = await f.handler(request());
    assert.equal(result.status, expectedStatus);
    assert.equal(f.rows.size, 0);
    assert.equal(f.urls.length, 1);
  }
});

test('replacement credentials are freshly checked and cannot reuse a prior association', async () => {
  let current = profile();
  const fetcher = async (_url: string, key?: string) => { assert.ok(key); return response(current); };
  assert.deepEqual(await verifyImportCredential('old-dummy', auth, fetcher), { userId: 7, factionId: 55523 });
  current = profile(8);
  await assert.rejects(verifyImportCredential('new-dummy', auth, fetcher), /does not match/i);
  await assert.rejects(verifyImportCredential('old-dummy', auth, fetcher), /does not match/i);
});
test('verified identity returns a bounded faction name only from the matching upstream faction', async () => {
  const data = { ...profile(), faction: { id: auth.factionId, name: 'Verified Family' } };
  assert.deepEqual(await verifyImportCredential('dummy', auth, async () => response(data)),
    { userId: auth.id, factionId: auth.factionId, factionName: 'Verified Family' });
  for (const name of [undefined, null, '', ' ', 42, 'x'.repeat(201)]) {
    const result = await verifyImportCredential('dummy', auth, async () => response({ ...data, faction: { id: auth.factionId, name } }));
    assert.equal(result.factionName, undefined);
  }
  await assert.rejects(verifyImportCredential('dummy', auth, async () => response({ ...data, faction: { id: 53765, name: 'Other Family' } })), { status: 403 });
});

test('reimport counts only persisted IDs and reports duplicates', async () => {
  const f = fixture();
  const first = await (await f.handler(request())).json();
  const second = await (await f.handler(request())).json();
  assert.equal(first.ok, true); assert.equal(first.inserted, 2); assert.equal(first.duplicates, 0);
  assert.equal(second.ok, true); assert.equal(second.inserted, 0); assert.equal(second.duplicates, 2);
  assert.equal(f.rows.size, 2);
  assert.deepEqual(first.source, { userId: 7, factionId: 55523 });
});

test('DB failure returns incomplete scope and safe retry counters without leaking SQL', async () => {
  const f = fixture({ pages: [page([1, 2], '?from=10'), page([3])], failBatch: 2 });
  const res = await f.handler(request()); const data = await res.json();
  assert.equal(res.status, 500); assert.equal(data.ok, false); assert.equal(data.partial, true);
  assert.equal(data.inserted, 2); assert.equal(data.duplicates, 0); assert.equal(data.failedRows, 1);
  assert.equal(data.pages, 1); assert.equal(data.pagesFetched, 2);
  assert.deepEqual(data.resume, { from: 10, to: 100 });
  assert.equal(data.error, 'Database write failed');
  assert.equal(f.rows.size, 2);
});

test('first DB failure is never an unconditional success', async () => {
  const f = fixture({ failBatch: 1 }); const res = await f.handler(request()); const data = await res.json();
  assert.equal(res.status, 500); assert.equal(data.ok, false); assert.equal(data.partial, false); assert.equal(data.inserted, 0);
});

test('unsafe pagination never receives a key and returns a partial error', async () => {
  const f = fixture({ pages: [page([1], 'https://evil.test/v2/faction/attacks?from=10')] });
  const res = await f.handler(request()); const data = await res.json();
  assert.equal(res.status, 502); assert.equal(data.ok, false); assert.equal(data.partial, true);
  assert.equal(f.urls.length, 2); assert.ok(f.urls.every(url => new URL(url).origin === 'https://api.torn.com'));
  assert.deepEqual(data.resume, { from: 1, to: 100 });
});

test('multi-page cursor cycles terminate with an explicit error', async () => {
  const f = fixture({ pages: [page([1], '?from=10'), page([2], '?from=20'), page([3], '?from=10')] });
  const res = await f.handler(request()); const data = await res.json();
  assert.equal(res.status, 502); assert.match(data.error, /cycle/i); assert.equal(data.pages, 3);
  assert.equal(f.urls.length, 4);
});

test('a short stationary boundary page probes the remaining seconds instead of failing', async () => {
  const f = fixture({ pages: [
    page([1], '?from=10'),
    page([1], '?from=10'),
    page([], '?from=21'),
  ] });
  const res = await f.handler(request('dummy-key', 1, 20)); const data = await res.json();
  assert.equal(res.status, 200); assert.equal(data.ok, true);
  assert.equal(data.inserted, 1); assert.equal(data.duplicates, 1);
  assert.equal(data.pages, 3);
  assert.deepEqual(f.urls.slice(1).map(url => Number(new URL(url).searchParams.get('from'))), [1, 10, 11]);
});

test('a retry at the last attack second imports the boundary and checks for later attacks', async () => {
  const f = fixture({ pages: [page([1, 2], '?from=10'), page([3])] });
  const res = await f.handler(request('dummy-key', 10, 20)); const data = await res.json();
  assert.equal(res.status, 200); assert.equal(data.ok, true);
  assert.equal(data.inserted, 3); assert.equal(f.rows.size, 3);
  assert.equal(new URL(f.urls[2]).searchParams.get('from'), '11');
});

test('a full page at a stationary cursor remains incomplete rather than skipping a saturated second', async () => {
  const f = fixture({ pages: [page(Array.from({ length: 100 }, (_, i) => i + 1), '?from=10')] });
  const res = await f.handler(request('dummy-key', 10, 20)); const data = await res.json();
  assert.equal(res.status, 502); assert.equal(data.ok, false);
  assert.equal(data.inserted, 100); assert.match(data.error, /cycle/i);
  assert.deepEqual(data.resume, { from: 10, to: 20 });
  assert.equal(f.urls.length, 2);
});

test('a cursor at the inclusive upper bound still fetches attacks ending on that second', async () => {
  const f = fixture({ pages: [page([1], '?from=20'), page([2, 3], '?from=20')] });
  const res = await f.handler(request('dummy-key', 10, 20)); const data = await res.json();
  assert.equal(res.status, 200); assert.equal(data.ok, true);
  assert.equal(data.inserted, 3); assert.equal(f.rows.size, 3);
  assert.equal(new URL(f.urls[2]).searchParams.get('from'), '20');
  assert.equal(f.urls.length, 3);
});

test('an upper-bound page budget returns a valid range that can be retried', async () => {
  const f = fixture({ pages: [page([1], '?from=20'), page([2])], maxPages: 1 });
  const res = await f.handler(request('dummy-key', 10, 20)); const data = await res.json();
  assert.equal(res.status, 502); assert.equal(data.ok, false);
  assert.deepEqual(data.resume, { from: 19, to: 20 });
  const retry = await f.handler(request('dummy-key', data.resume.from, data.resume.to));
  assert.equal(retry.status, 200); assert.equal((await retry.json()).ok, true);
  assert.equal(f.rows.size, 2);
});

test('an upper-bound database failure returns a nonempty retry range', async () => {
  const f = fixture({ pages: [page([1], '?from=20'), page([2])], failBatch: 2 });
  const res = await f.handler(request('dummy-key', 10, 20)); const data = await res.json();
  assert.equal(res.status, 500); assert.equal(data.ok, false);
  assert.deepEqual(data.resume, { from: 19, to: 20 });
  assert.equal(data.inserted, 1); assert.equal(data.failedRows, 1);
});

test('explicit page ceiling returns a retry cursor', async () => {
  const f = fixture({ pages: [page([1], '?from=10')], maxPages: 1 });
  const res = await f.handler(request()); const data = await res.json();
  assert.equal(res.status, 502); assert.match(data.error, /page budget/i);
  assert.deepEqual(data.resume, { from: 10, to: 100 }); assert.equal(f.urls.length, 2);
});

test('elapsed upstream budget prevents another page request', async () => {
  let tick = 0;
  const f = fixture({ pages: [page([1], '?from=10')], maxDurationMs: 100, now: () => tick++ < 4 ? 0 : 101 });
  const res = await f.handler(request()); const data = await res.json();
  assert.equal(res.status, 502); assert.match(data.error, /time budget/i);
});

test('valid pagination completes and does not import past the requested range', async () => {
  const f = fixture({ pages: [page([1], '?from=10&key=attacker&to=9999'), page([2], '?from=101')] });
  const res = await f.handler(request()); const data = await res.json();
  assert.equal(res.status, 200); assert.equal(data.ok, true); assert.equal(data.pages, 2); assert.equal(data.inserted, 2);
  assert.equal(f.urls.length, 3); assert.equal(new URL(f.urls[2]).searchParams.get('to'), '100');
});

test('malformed upstream arrays fail instead of reporting an empty success', async () => {
  const f = fixture({ pages: [{ attacks: { id: 1 } }] }); const res = await f.handler(request());
  assert.equal(res.status, 502); assert.equal((await res.json()).ok, false);
});

test('ranges longer than 31 days are rejected before upstream verification', async () => {
  const f = fixture(); const res = await f.handler(request('dummy-key', 1, 31 * 86400 + 2));
  assert.equal(res.status, 400); assert.equal(f.urls.length, 0); assert.equal(f.rows.size, 0);
});

test('a stalled upstream response terminates within the time budget without writes', async () => {
  const f = fixture({ maxDurationMs: 20, fetchPage: async () => new Promise<Response>(() => {}) });
  const res = await f.handler(request()); const data = await res.json();
  assert.equal(res.status, 502); assert.match(data.error, /time budget/); assert.equal(f.rows.size, 0);
});

test('an upstream failure after completed pages reports persisted counts and resume scope', async () => {
  const f = fixture({ pages: [page([1], '?from=10'), { error: { error: 'bad fixture' } }] });
  const res = await f.handler(request()); const data = await res.json();
  assert.equal(res.status, 502); assert.equal(data.ok, false); assert.equal(data.partial, true);
  assert.equal(data.inserted, 1); assert.deepEqual(data.resume, { from: 10, to: 100 });
});

test('a stalled page response body is covered by the time budget', async () => {
  const slow = response({}); slow.json = async () => new Promise(() => {});
  const f = fixture({ maxDurationMs: 20, fetchPage: async () => slow });
  const res = await f.handler(request()); const data = await res.json();
  assert.equal(res.status, 502); assert.match(data.error, /time budget/); assert.equal(f.rows.size, 0);
});

test('retrying the incomplete scope completes without double-counting previously persisted IDs', async () => {
  const stored = new Set<number>(); let fail = true;
  const handler = createImportHandler({
    endpoint: 'attacks', getAuth: async () => auth, mapRow: (row: { id: number }) => row, delay: async () => {},
    fetchApi: async url => new URL(url).pathname === '/v2/user'
      ? response(profile()) : response(new URL(url).searchParams.get('from') === '1' ? page([1, 2], '?from=10') : page([3, 4])),
    insertBatch: async rows => {
      if (rows[0].id === 3 && fail) { fail = false; throw new Error('disposable batch failure'); }
      const inserted = rows.filter(row => !stored.has(row.id)); inserted.forEach(row => stored.add(row.id)); return inserted;
    },
  });
  const partial = await (await handler(request())).json();
  assert.equal(partial.inserted, 2); assert.equal(partial.ok, false);
  const retry = await (await handler(request('dummy-key', partial.resume.from, partial.resume.to))).json();
  assert.equal(retry.ok, true); assert.equal(retry.inserted, 2); assert.equal(retry.duplicates, 0); assert.equal(stored.size, 4);
  const replay = await (await handler(request())).json();
  assert.equal(replay.inserted, 0); assert.equal(replay.duplicates, 4);
});

test('compatibility import handler rejects an oversized body before upstream calls or writes', async()=>{
 const f=fixture();
 const req=new Request('https://app.test/import',{method:'POST',headers:{'X-Torn-ApiKey':'dummy-key'},body:JSON.stringify({from:1,to:100,padding:'x'.repeat(17000)})});
 assert.equal((await f.handler(req)).status,413);assert.equal(f.rows.size,0);assert.equal(f.urls.length,0);
});
