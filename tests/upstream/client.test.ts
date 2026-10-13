import assert from 'node:assert/strict';
import test from 'node:test';
import { createTornClient } from '../../src/lib/upstream-client.ts';
import { createUpstreamFetcher, UpstreamError } from '../../src/lib/upstream-fetch.ts';
import { RequestLimitError } from '../../src/lib/request-limits.ts';
const roster = (key = 'dummy') => `https://api.torn.com/v2/faction/55523/members?key=${key}`;
const profile = { profile: { id: 777, name: 'fixture' }, faction: { id: 55523 } };

test('cold/restarted client single-flights owner proof and preserves requested reads', async () => {
  let proofs = 0, reads = 0;
  const client = createTornClient(createUpstreamFetcher({ fetch: async url => {
    if (new URL(String(url)).pathname === '/v2/user') { proofs++; return Response.json(profile); }
    reads++; return Response.json({ members: [] });
  } }));
  const responses = await Promise.all(Array.from({ length: 3 }, () => client.fetch(roster())));
  for (const response of responses) assert.deepEqual(await response.json(), { members: [] });
  assert.equal(proofs, 1); assert.equal(reads, 3);
  await client.fetch(roster()); assert.equal(proofs, 1);
});

test('direct login proof never recursively bootstraps and its request spends owner budget', async () => {
  let calls = 0;
  const client = createTornClient(createUpstreamFetcher({ ownerLimit: 2, fetch: async () => { calls++; return Response.json(profile); } }));
  await client.fetch('https://api.torn.com/v2/user?selections=basic,faction&key=dummy');
  await client.fetch(roster());
  await assert.rejects(client.fetch(roster()), RequestLimitError);
  assert.equal(calls, 2);
});

test('two cold keys proved to the same owner share budget including both proof lookups', async () => {
  let calls = 0;
  const client = createTornClient(createUpstreamFetcher({ ownerLimit: 5, fetch: async url => {
    calls++; return Response.json(new URL(String(url)).pathname === '/v2/user' ? profile : { members: [] });
  } }));
  await client.fetch(roster('one')); await client.fetch(roster('two'));
  await client.fetch(roster('one'));
  await assert.rejects(client.fetch(roster('two')), RequestLimitError);
  assert.equal(calls, 5);
});

test('failed/malformed bootstrap sends no requested read and does not retain a pending flight', async () => {
  let calls = 0;
  const client = createTornClient(createUpstreamFetcher({ fetch: async () => { calls++; return Response.json({ error: { code: 2 } }); } }));
  assert.deepEqual(await (await client.fetch(roster())).json(), { error: { code: 2 } });
  await assert.rejects(client.fetch(roster()), RequestLimitError);
  assert.equal(calls, 1);
  const malformed = createTornClient(createUpstreamFetcher({ fetch: async () => Response.json({ profile: { id: '777' } }) }));
  await assert.rejects(malformed.fetch(roster()), UpstreamError);
});

test('shared proof waiters have finite capacity and caller abort does not cancel another waiter', async () => {
  let resolve!: (response: Response) => void;
  const gate = new Promise<Response>(r => { resolve = r; });
  const upstream = createUpstreamFetcher({ fetch: async url => new URL(String(url)).pathname === '/v2/user' ? gate : Response.json({ members: [] }) });
  const client = createTornClient(upstream, { maxWaitersPerKey: 2, maxWaiters: 2 });
  const controller = new AbortController();
  const first = client.fetch(roster(), undefined, controller.signal);
  const second = client.fetch(roster());
  await assert.rejects(client.fetch(roster()), RequestLimitError);
  controller.abort();
  await assert.rejects(first, (e: unknown) => e instanceof UpstreamError && e.status === 499);
  resolve(Response.json(profile));
  assert.equal((await second).status, 200);
});

test('last waiter disconnect aborts upstream bootstrap and releases the proof slot', async () => {
  let aborted = false, attempts = 0;
  const upstream = createUpstreamFetcher({ fetch: async (_url, init) => {
    if (++attempts > 1) return Response.json(profile);
    return new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => {
      aborted = true; reject(init!.signal!.reason);
    }, { once: true }));
  } });
  const client = createTornClient(upstream, { maxProofs: 1 });
  const controller = new AbortController();
  const pending = client.fetch(roster(), undefined, controller.signal);
  controller.abort();
  await assert.rejects(pending, (e: unknown) => e instanceof UpstreamError && e.status === 499);
  assert.equal(aborted, true);
  assert.equal((await client.fetch(roster())).status, 200);
  assert.equal(attempts, 3);
});
