import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPayoutHandler } from '../../src/lib/payout-handler';
const actor = { id: 1, name: 'Fixture', factionId: 55523, position: 'Leader' };
function streamRequest(chunks: string[], length?: string) {
  return new Request('https://fixture.test', { method: 'POST', duplex: 'half', headers: length ? { 'Content-Length': length } : {},
    body: new ReadableStream({ start(c) { for (const chunk of chunks) c.enqueue(new TextEncoder().encode(chunk)); c.close(); } }),
  } as RequestInit);
}
test('payout writes reject chunked oversized bodies before opening a report transaction', async () => {
  let writes = 0;
  const handler = createPayoutHandler(async () => actor, async () => { writes++; return {} as any; });
  for (const length of [undefined, '2']) {
    const response = await handler(streamRequest(['{"name":"fixture","padding":"', 'x'.repeat(17000), '"}'], length));
    assert.equal(response.status, 413);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  }
  assert.equal(writes, 0);
});
test('payout body schemas reject invalid report names and malformed input before a transaction', async () => {
  const handler = createPayoutHandler(async () => actor, async () => { throw new Error('must not write'); });
  for (const text of ['{', '[]', '{"name":"../escape"}', JSON.stringify({ name: 'x'.repeat(201) })]) {
    assert.equal((await handler(streamRequest([text]))).status, 400);
  }
});
test('unauthorized payout callers cannot make the server parse a stalled body', async () => {
  const handler = createPayoutHandler(async () => null, async () => { throw new Error('must not write'); });
  const request = new Request('https://fixture.test', { method: 'POST', body: new ReadableStream(), duplex: 'half' } as RequestInit);
  assert.equal((await handler(request)).status, 401);
  assert.equal(request.bodyUsed, false);
});
