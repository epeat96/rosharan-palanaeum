import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FactionRosterStore } from '../../src/lib/roster-state';
import { fetchFactionMembers } from '../../src/lib/roster-client';

const factions = [{ id: 1, name: 'Alliance' }, { id: 2, name: 'Vanguard' }];
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('successful factions remain available when another faction fails, and retry only loads failures', async () => {
  const calls: number[] = [];
  let broken = true;
  const store = new FactionRosterStore(factions, async f => {
    calls.push(f.id);
    if (f.id === 2 && broken) throw new Error('HTTP 503');
    return [{ name: f.id === 1 ? 'Kaladin' : 'Shallan' }];
  });
  await store.refresh();
  assert.deepEqual(store.getSnapshot().map(f => [f.members.length, Boolean(f.error)]), [[1, false], [0, true]]);
  broken = false;
  await store.retryFailed();
  assert.deepEqual(calls, [1, 2, 2]);
  assert.equal(store.getSnapshot()[1].members[0].name, 'Shallan');
  assert.equal(store.getSnapshot()[0].members[0].name, 'Kaladin');
});

test('refresh retains the last known faction roster and freshness when the replacement fails', async () => {
  const next = deferred<{ name: string }[]>();
  let first = true;
  const store = new FactionRosterStore([factions[0]], async () => {
    if (first) { first = false; return [{ name: 'Kaladin' }]; }
    return next.promise;
  });
  await store.refresh();
  const timestamp = store.getSnapshot()[0].updatedAt;
  const refreshing = store.refresh();
  assert.equal(store.getSnapshot()[0].loading, true);
  assert.deepEqual(store.getSnapshot()[0].members, [{ name: 'Kaladin' }]);
  next.reject(new Error('Torn error 5: Too many requests'));
  await refreshing;
  assert.equal(store.getSnapshot()[0].members[0].name, 'Kaladin');
  assert.equal(store.getSnapshot()[0].updatedAt, timestamp);
  assert.match(store.getSnapshot()[0].error!, /Torn error 5/);
});

test('overlapping refreshes cannot issue a second request for an in-flight faction', async () => {
  const next = deferred<string[]>();
  let requests = 0;
  const store = new FactionRosterStore([factions[0]], async () => { requests++; return next.promise; });
  const first = store.refresh();
  const second = store.refresh();
  next.resolve(['Kaladin']);
  await Promise.all([first, second]);
  assert.equal(requests, 1);
  assert.deepEqual(store.getSnapshot()[0].members, ['Kaladin']);
});

test('a faction that finishes first is published while another remains loading', async () => {
  const next = deferred<string[]>();
  const store = new FactionRosterStore(factions, async f => f.id === 1 ? ['Kaladin'] : next.promise);
  const work = store.refresh();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(store.getSnapshot()[0].members, ['Kaladin']);
  assert.equal(store.getSnapshot()[0].loading, false);
  assert.equal(store.getSnapshot()[1].loading, true);
  next.resolve([]);
  await work;
  assert.ok(store.getSnapshot()[1].updatedAt);
  assert.equal(store.getSnapshot()[1].error, null);
});

const member = { id: 100, name: 'Kaladin', level: 50, position: 'Knight', days_in_faction: 20,
  status: { state: 'Okay', description: 'Okay', color: 'green' },
  last_action: { status: 'Online', relative: 'Now', timestamp: 1 },
  is_revivable: true, is_on_wall: false, is_in_oc: false, has_early_discharge: false };
const responseFetch = (response: Response): typeof fetch => async () => response;

test('HTTP errors retain their HTTP classification even with a Torn-shaped response', async () => {
  await assert.rejects(fetchFactionMembers(factions[0], '', 'dummy', responseFetch(
    new Response(JSON.stringify({ error: { code: 5, error: 'Rate limit' } }), { status: 429 })
  )), /Too many requests/);
});

test('HTTP 200 Torn errors are distinct from transport failures', async () => {
  await assert.rejects(fetchFactionMembers(factions[0], '', 'dummy', responseFetch(
    new Response(JSON.stringify({ error: { code: 2, error: 'Incorrect key' } }))
  )), /Torn rejected this key/);
  await assert.rejects(fetchFactionMembers(factions[0], '', 'dummy', async () => { throw new TypeError('offline'); }), /Cannot connect to Torn/);
});

test('malformed or missing member lists are errors rather than complete empty rosters', async () => {
  for (const data of [{}, { members: {} }, { members: [{ name: 'bad' }] }]) {
    await assert.rejects(fetchFactionMembers(factions[0], '', 'dummy', responseFetch(new Response(JSON.stringify(data)))), /Cannot read the member list/);
  }
  assert.deepEqual(await fetchFactionMembers(factions[0], '', 'dummy', responseFetch(new Response('{"members":[]}'))), []);
});

test('member requests use the cookie credential contract under a base path', async () => {
  const fetcher: typeof fetch = async (url, options) => {
    assert.equal(url, '/palanaeum/api/torn/faction/1/members');
    assert.equal(new Headers(options?.headers).get('X-Torn-ApiKey'), null);
    assert.equal(options?.credentials, 'same-origin');
    return new Response(JSON.stringify({ members: [member] }));
  };
  assert.deepEqual(await fetchFactionMembers(factions[0], '/palanaeum/', 'dummy', fetcher), [member]);
});

for (const field of ['description', 'relative']) {
  for (const bad of [undefined, null, 7, {}]) {
    test(`rejects malformed rendered ${field} before replacing faction data (${String(bad)})`, async () => {
      const malformed = structuredClone(member) as any;
      if (field === 'description') malformed.status.description = bad;
      else malformed.last_action.relative = bad;
      let refresh = false;
      const store = new FactionRosterStore<typeof member>(factions, faction => fetchFactionMembers(faction, '', 'dummy',
        responseFetch(new Response(JSON.stringify({ members: [refresh && faction.id === 1 ? malformed : { ...member, id: faction.id, name: faction.name }] })))));
      await store.refresh();
      const first = store.getSnapshot()[0];
      refresh = true;
      await store.refresh();
      assert.equal(store.getSnapshot()[0].members, first.members);
      assert.equal(store.getSnapshot()[0].updatedAt, first.updatedAt);
      assert.match(store.getSnapshot()[0].error!, /Cannot read the member list.*try again/);
      assert.equal(store.getSnapshot()[1].error, null);
      assert.equal(store.getSnapshot()[1].members[0].name, 'Vanguard');
    });
  }
}

test('roster boundary rejects unsafe rendered IDs, numerics, grouping keys and flags', async () => {
  for (const patch of [{ id: NaN }, { id: 0 }, { id: 1.5 }, { id: Number.MAX_SAFE_INTEGER + 1 },
    { level: -1 }, { level: Infinity }, { days_in_faction: -1 }, { name: '' }, { position: '__proto__' },
    { position: 'constructor' }, { is_on_wall: 'false' }, { is_in_oc: {} },
    { last_action: { ...member.last_action, timestamp: -1 } }]) {
    await assert.rejects(fetchFactionMembers(factions[0], '', 'dummy', responseFetch(new Response(JSON.stringify({ members: [{ ...member, ...patch }] })))), /Cannot read the member list/);
  }
});

test('cookie-authenticated roster reads work without a browser-readable key', async () => {
  let called = false;
  const fetcher: typeof fetch = async (_url, options) => {
    called = true;
    assert.equal(options?.credentials, 'same-origin');
    assert.equal(new Headers(options?.headers).get('X-Torn-ApiKey'), null);
    return new Response(JSON.stringify({ members: [member] }));
  };
  assert.deepEqual(await fetchFactionMembers(factions[0], '/', null, fetcher), [member]);
  assert.equal(called, true);
});
