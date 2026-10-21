import assert from 'node:assert/strict';
import { test } from 'node:test';
async function contract() {
  const module = await import('../../src/lib/admin-permissions-handler').catch(() => null);
  assert.ok(module, 'permission mutation must use the bounded validated handler');
  return module;
}
const leader = { id: 10, name: 'Leader fixture', factionId: 55523, position: 'Leader' };
const body = { userId: 22, can_edit_guides: true, name: 'forged-name', faction_id: 9999 };
function request(value: unknown = body) {
  return new Request('http://fixture.test/api/admin/users', { method: 'POST', body: JSON.stringify(value) });
}
async function fixture(options: Record<string, unknown> = {}) {
  const { createPermissionMutationHandler } = await contract();
  const events: any[] = [], writes: any[] = [], calls: number[] = [];
  const handler = createPermissionMutationHandler({
    authenticate: async () => leader,
    getKey: async () => 'synthetic-server-only-key',
    fetchRoster: async (id: number, key: string, signal: AbortSignal) => {
      assert.equal(key, 'synthetic-server-only-key');
      assert.ok(signal instanceof AbortSignal);
      calls.push(id);
      return new Response(JSON.stringify({ members: id === 53765 ? [{ id: 22, name: 'Verified target' }] : [] }));
    },
    persist: async (row: unknown) => { writes.push(row); },
    recordEvent: async (event: unknown) => { events.push(event); },
    ...options,
  });
  return { handler, events, writes, calls };
}

test('permission mutations verify fresh leadership before reading expensive payloads', async () => {
  for (const auth of [null, { ...leader, position: 'Member' }]) {
    let cancelled = false;
    const stream = new ReadableStream({ cancel() { cancelled = true; } });
    const req = new Request('http://fixture.test', { method: 'POST', body: stream, duplex: 'half' } as RequestInit);
    const { handler, writes, calls, events } = await fixture({ authenticate: async () => auth });
    const response = await handler(req);
    assert.equal(response.status, auth ? 403 : 401);
    assert.equal(req.bodyUsed, false);
    assert.equal(cancelled, false);
    assert.deepEqual(writes, []);
    assert.deepEqual(calls, []);
    assert.equal(events[0].outcome, 'denied');
  }
});

test('permission mutation bounds malformed, oversized and wrong-type payloads before upstream or writes', async () => {
  for (const [value, status] of [['{', 400], [JSON.stringify({ ...body, userId: '22' }), 400], [JSON.stringify({ ...body, padding: 'x'.repeat(17000) }), 413]] as const) {
    const { handler, writes, calls } = await fixture();
    const response = await handler(new Request('http://fixture.test', { method: 'POST', body: value }));
    assert.equal(response.status, status);
    assert.deepEqual(writes, []);
    assert.deepEqual(calls, []);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.equal((await response.json()).requestId, response.headers.get('X-Request-Id'));
  }
});

test('permission changes derive target identity from server roster and correlate committed event', async () => {
  const { handler, writes, events, calls } = await fixture();
  const response = await handler(request());
  assert.equal(response.status, 200);
  assert.deepEqual(calls, [55523, 53765, 56416]);
  assert.deepEqual(writes, [{ id: 22, name: 'Verified target', faction_id: 53765, can_edit_guides: true }]);
  assert.equal(events[0].event, 'permission');
  assert.equal(events[0].action, 'guide_edit_grant');
  assert.equal(events[0].outcome, 'success');
  assert.equal(events[0].requestId, response.headers.get('X-Request-Id'));
  assert.deepEqual(events[0].scope, { type: 'family', targetActorId: 22 });
  assert.doesNotMatch(JSON.stringify(events), /Leader fixture|Verified target|forged|synthetic-server-only-key/);
});

test('permission revocation emits its own action after persistence', async () => {
  let committed = false;
  const events: any[] = [];
  const { handler } = await fixture({ persist: async () => { committed = true; }, recordEvent: async (event: any) => { assert.equal(committed, true); events.push(event); } });
  assert.equal((await handler(request({ ...body, can_edit_guides: false }))).status, 200);
  assert.equal(events[0].action, 'guide_edit_revoke');
});

test('permission target verification fails closed for unavailable, malformed or ambiguous rosters', async () => {
  for (const payload of [{ members: [{ id: 22, name: 'Duplicate' }] }, { members: [] }, { members: [{ id: '22', name: 'Bad' }] }, { error: {} }]) {
    const { handler, writes } = await fixture({ fetchRoster: async () => new Response(JSON.stringify(payload)) });
    assert.ok([403, 502].includes((await handler(request())).status));
    assert.deepEqual(writes, []);
  }
  const { handler, writes } = await fixture({ fetchRoster: async (id: number) => id === 53765
    ? new Response(JSON.stringify({ members: [{ id: 22, name: 'Target' }] })) : new Response('{}', { status: 503 }) });
  assert.equal((await handler(request())).status, 502);
  assert.deepEqual(writes, []);
});

test('database errors emit sanitized correlated failure events and preserve safe JSON errors', async () => {
  const { handler, events } = await fixture({ persist: async () => { throw new Error('private SQL synthetic-key'); } });
  const response = await handler(request());
  assert.equal(response.status, 500);
  assert.equal(events[0].outcome, 'failure');
  assert.equal(events[0].requestId, response.headers.get('X-Request-Id'));
  assert.doesNotMatch(await response.text(), /SQL|synthetic-key/);
});

test('permission response and event share the authorization layer request ID', async () => {
  const id = 'b4676338-2da5-47ac-a01f-92921809d9fd';
  const { handler, events } = await fixture({ requestId: () => id });
  const response = await handler(request());
  assert.equal(response.headers.get('X-Request-Id'), id);
  assert.equal(events[0].requestId, id);
});
