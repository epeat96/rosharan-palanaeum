import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PermissionStore, readPermissions, writePermission } from '../../src/lib/roster-permissions';

const member = { id: 100, name: 'Kaladin', faction_id: 55523 };
const other = { id: 200, name: 'Shallan', faction_id: 53765 };
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('rapid toggles for one member are locked until the authoritative read completes', async () => {
  const write = deferred<void>();
  const confirmation = deferred<Record<number, boolean>>();
  let reads = 0;
  let writes = 0;
  const store = new PermissionStore(async () => ++reads === 1 ? { 100: false } : confirmation.promise,
    async () => { writes++; await write.promise; });
  await store.reload();
  const first = store.update(member, true);
  assert.equal(store.getSnapshot().pending[100], true);
  assert.equal(store.getSnapshot().values[100], true);
  assert.equal(await store.update(member, false), false);
  assert.equal(writes, 1);
  write.resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(store.getSnapshot().pending[100], true);
  assert.equal(await store.update(member, false), false);
  confirmation.resolve({ 100: true });
  await first;
  assert.equal(store.getSnapshot().values[100], true);
  assert.equal(store.getSnapshot().pending[100], false);
});

test('a failed write is reconciled from the server instead of reverting by negating the requested value', async () => {
  let reads = 0;
  const store = new PermissionStore(async () => ++reads === 1 ? { 100: false } : { 100: true },
    async () => { throw new Error('Network error after commit'); });
  await store.reload();
  await store.update(member, true);
  assert.equal(store.getSnapshot().values[100], true);
  assert.match(store.getSnapshot().feedback[100].message, /Network error/);
  assert.equal(store.getSnapshot().uncertain[100], false);
});

test('successful POST acknowledgment cannot override a different confirmed permission', async () => {
  const store = new PermissionStore(async () => ({ 100: false }), async () => {});
  await store.reload();
  await store.update(member, true);
  assert.equal(store.getSnapshot().values[100], false);
  assert.equal(store.getSnapshot().feedback[100].kind, 'error');
});

test('unknown write outcome keeps the last confirmed value and blocks further writes until recheck succeeds', async () => {
  let reads = 0;
  let writes = 0;
  let failRead = true;
  const store = new PermissionStore(async () => {
    if (++reads === 1) return { 100: false };
    if (failRead) throw new Error('HTTP 503');
    return { 100: true };
  }, async () => { writes++; throw new Error('Connection lost'); });
  await store.reload();
  await store.update(member, true);
  assert.equal(store.getSnapshot().values[100], false);
  assert.equal(store.getSnapshot().uncertain[100], true);
  assert.equal(await store.update(member, false), false);
  assert.equal(writes, 1);
  failRead = false;
  await store.reload();
  assert.equal(store.getSnapshot().values[100], true);
  assert.equal(store.getSnapshot().uncertain[100], undefined);
  assert.match(store.getSnapshot().feedback[100].message, /confirmed/i);
});

test('different member writes are independent and confirmation never clobbers another pending optimistic value', async () => {
  const firstWrite = deferred<void>();
  const secondWrite = deferred<void>();
  const store = new PermissionStore(async () => ({ 100: false, 200: true }), async m => {
    await (m.id === 100 ? firstWrite.promise : secondWrite.promise);
  });
  await store.reload();
  const first = store.update(member, true);
  const second = store.update(other, false);
  firstWrite.resolve();
  await first;
  assert.equal(store.getSnapshot().values[100], false);
  assert.equal(store.getSnapshot().values[200], false);
  assert.equal(store.getSnapshot().pending[200], true);
  secondWrite.resolve();
  await second;
  assert.equal(store.getSnapshot().values[200], true);
});

test('full permission reload cannot overlap writes and failed reload retains known state', async () => {
  let fail = false;
  const write = deferred<void>();
  let reads = 0;
  const store = new PermissionStore(async () => {
    reads++;
    if (fail) throw new Error('HTTP 503');
    return { 100: true };
  }, async () => { await write.promise; });
  await store.reload();
  const update = store.update(member, false);
  assert.equal(await store.reload(), false);
  assert.equal(reads, 1);
  write.resolve();
  await update;
  fail = true;
  await store.reload();
  assert.equal(store.getSnapshot().values[100], true);
  assert.match(store.getSnapshot().error!, /HTTP 503/);
  assert.equal(store.getSnapshot().ready, false);
  assert.equal(await store.update(member, false), false);
});

test('malformed permissions cannot silently grant or revoke access, missing DB members default to false', async () => {
  for (const payload of [{}, [{ id: 100, can_edit_guides: 'false' }], [{ id: '100', can_edit_guides: true }]]) {
    await assert.rejects(readPermissions('', 'dummy', async () => new Response(JSON.stringify(payload))), /Cannot read permissions/);
  }
  const store = new PermissionStore(async () => ({}), async () => {});
  await store.reload();
  await store.update(member, true);
  assert.equal(store.getSnapshot().values[100], false);
});

test('permission API requests use the cookie and send only validated mutation fields', async () => {
  const fetcher: typeof fetch = async (url, options) => {
    assert.equal(url, '/palanaeum/api/admin/users');
    assert.equal(new Headers(options?.headers).get('X-Torn-ApiKey'), null);
    assert.equal(options?.credentials, 'same-origin');
    if (options?.method === 'POST') {
      assert.deepEqual(JSON.parse(options.body as string), { userId: 100, can_edit_guides: true });
      return new Response('{"success":true}');
    }
    return new Response('[{"id":100,"can_edit_guides":true}]');
  };
  assert.deepEqual(await readPermissions('/palanaeum/', 'dummy', fetcher), { 100: true });
  await writePermission(member, true, '/palanaeum/', 'dummy', fetcher);
  await assert.rejects(writePermission(member, true, '', 'dummy', async () => new Response('{"success":true}', { status: 500 })), /Cannot load this list right now/);
});


test('permission reads and writes work without a browser-readable credential', async () => {
  const fetcher: typeof fetch = async (_url, options) => new Response(options?.method === 'POST' ? '{"success":true}' : '[{"id":100,"can_edit_guides":false}]');
  assert.deepEqual(await readPermissions('', null, fetcher), { 100: false });
  await writePermission(member, false, '', null, fetcher);
});

test('unsafe numeric permission IDs cannot replace a confirmed permission snapshot', async () => {
  for (const id of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(readPermissions('', null, async () => new Response(JSON.stringify([{ id, can_edit_guides: true }]))), /Cannot read permissions/);
  }
});

test('committed permission write publishes once only after a later authoritative Recheck', async () => {
  let serverValue = false;
  let failRead = false;
  let notifications = 0;
  const confirmation = deferred<Record<number, boolean>>();
  let rechecking = false;
  const store = new PermissionStore(async () => {
    if (rechecking) return confirmation.promise;
    if (failRead) throw new Error('HTTP 503');
    return { 100: serverValue };
  }, async () => { serverValue = true; failRead = true; }, () => { notifications++; });
  await store.reload();
  assert.equal(notifications, 0, 'initial load is not a confirmed write');
  await store.update(member, true);
  assert.equal(serverValue, true, 'the server committed the write');
  assert.equal(store.getSnapshot().values[100], false);
  assert.equal(store.getSnapshot().uncertain[100], true);
  assert.equal(notifications, 0, 'failed immediate read must not announce the write');
  assert.equal(await store.reload(), false);
  assert.equal(notifications, 0, 'failed Recheck must not announce the write');
  rechecking = true;
  const recheck = store.reload();
  assert.equal(notifications, 0, 'pending Recheck must not announce the write');
  confirmation.resolve({ 100: true });
  assert.equal(await recheck, true);
  assert.equal(store.getSnapshot().values[100], true);
  assert.equal(store.getSnapshot().uncertain[100], undefined);
  assert.equal(notifications, 1);
  await store.reload();
  assert.equal(notifications, 1, 'ordinary refresh cannot reannounce a settled write');
});

test('matching immediate authority publishes once, including a lost POST response, never optimistically', async () => {
  for (const lostResponse of [false, true]) {
    let notifications = 0;
    const confirmation = deferred<Record<number, boolean>>();
    let reads = 0;
    const store = new PermissionStore(async () => ++reads === 1 ? { 100: false } : confirmation.promise,
      async () => { if (lostResponse) throw new Error('Response lost after commit'); }, () => { notifications++; });
    await store.reload();
    const update = store.update(member, true);
    assert.equal(store.getSnapshot().values[100], true);
    assert.equal(notifications, 0);
    confirmation.resolve({ 100: true });
    await update;
    assert.equal(notifications, 1);
    await store.reload();
    assert.equal(notifications, 1);
  }
});

for (const failImmediateRead of [false, true]) {
  test(`mismatched ${failImmediateRead ? 'Recheck' : 'immediate confirmation'} never publishes a confirmed write`, async () => {
    let reads = 0;
    let notifications = 0;
    let serverValue = false;
    const store = new PermissionStore(async () => {
      if (++reads === 2 && failImmediateRead) throw new Error('HTTP 503');
      return { 100: serverValue };
    }, async () => {}, () => { notifications++; });
    await store.reload();
    await store.update(member, true);
    await store.reload();
    assert.equal(notifications, 0);
    // Later unrelated server changes must not revive the mismatched attempt.
    serverValue = true;
    await store.reload();
    assert.equal(notifications, 0);
  });
}
