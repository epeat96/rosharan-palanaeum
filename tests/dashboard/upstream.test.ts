import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDashboardRoster } from '../../src/lib/dashboard-upstream';
import { DashboardSourceError } from '../../src/lib/dashboard-service';

test('bounded roster adapter uses only permitted faction endpoint through shared fetcher', async () => {
  const result = await loadDashboardRoster(55523, 'synthetic', async (url, key) => {
    assert.equal(url, 'https://api.torn.com/v2/faction/55523/members?key=synthetic'); assert.equal(key, 'synthetic');
    return Response.json({ members: [] });
  });
  assert.deepEqual(result, { members: [] });
  await assert.rejects(() => loadDashboardRoster(999, 'synthetic'), DashboardSourceError);
});
for (const [status, data, kind] of [
  [403, {}, 'permission'], [401, {}, 'reconnect'], [200, { error: { code: 2 } }, 'reconnect'],
  [200, { error: { code: 16 } }, 'permission'], [200, { error: { code: 5 } }, 'unavailable'], [503, {}, 'unavailable'],
] as const) test(`upstream ${status}/${JSON.stringify(data)} has explicit ${kind} recovery`, async () => {
  await assert.rejects(() => loadDashboardRoster(55523, 'synthetic', async () => Response.json(data, { status })),
    (error: unknown) => error instanceof DashboardSourceError && error.kind === kind);
});

for (const [status, kind] of [[401, 'reconnect'], [403, 'permission']] as const) {
  for (const [format, body] of [['empty', ''], ['HTML', '<html><body>Access denied</body></html>']] as const) {
    test(`upstream ${status} with ${format} body has explicit ${kind} recovery`, async () => {
      await assert.rejects(() => loadDashboardRoster(55523, 'synthetic', async () => new Response(body, { status })),
        (error: unknown) => error instanceof DashboardSourceError && error.kind === kind);
    });
  }
}

for (const status of [200, 503]) {
  test(`upstream ${status} with malformed JSON remains unavailable`, async () => {
    await assert.rejects(() => loadDashboardRoster(55523, 'synthetic', async () => new Response('<html>Unavailable</html>', { status })),
      (error: unknown) => error instanceof DashboardSourceError && error.kind === 'unavailable');
  });
}
