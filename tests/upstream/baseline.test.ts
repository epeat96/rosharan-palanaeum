import assert from 'node:assert/strict';
import test from 'node:test';
process.env.NODE_ENV='development';
process.env.DATABASE_URL='postgres://synthetic:synthetic@127.0.0.1:1/disposable';
const {installUnitSessionFixture}=await import('../helpers/session-fixture');
await installUnitSessionFixture();
const {fetchTornApi}=await import('../../src/lib/torn-api.ts');

test('concurrent calls cannot send more than 100 requests for a key in one minute', async () => {
  const originalFetch = globalThis.fetch;
  let sent = 0;
  globalThis.fetch = async () => { sent++; return Response.json({ profile: { id: 777, name: 'fixture' } }); };
  try {
    const results = await Promise.allSettled(Array.from({ length: 101 }, () => fetchTornApi('https://api.torn.com/v2/user?key=dummy-burst')));
    assert.ok(results.some(result => result.status === 'fulfilled'), 'fixture must permit successful requests');
    assert.ok(sent <= 100, `sent ${sent} requests`);
  } finally { globalThis.fetch = originalFetch; }
});
