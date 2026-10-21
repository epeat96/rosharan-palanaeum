import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPayoutHandler } from '../../src/lib/payout-handler';
import * as limits from '../../src/lib/api-validation';
import type { PayoutPlan } from '../../src/components/war/types';
const actor = { id: 1, name: 'Fixture', factionId: 55523, position: 'Leader' };
function streamRequest(chunks: string[], length?: string) {
  return new Request('https://fixture.test', { method: 'POST', duplex: 'half', headers: length ? { 'Content-Length': length } : {},
    body: new ReadableStream({ start(c) { for (const chunk of chunks) c.enqueue(new TextEncoder().encode(chunk)); c.close(); } }),
  } as RequestInit);
}
// Match the complete draft row sent by PayoutPanel, including member and paid.
function supportedDraft(name: string) {
  const members = Array.from({ length: 1000 }, (_, i) => ({
    attackerId: Number.MAX_SAFE_INTEGER - i, member: name, effectiveShares: 1,
  }));
  return {
    report: { provenance: { trust: 'server-generated' }, meta: { ourFactionId: actor.factionId }, attacks: { members } } as { provenance: { trust: string }; meta: { ourFactionId: number }; attacks: { members: typeof members }; payout?: PayoutPlan },
    body: { action: 'accept', reportId: '11111111-1111-4111-8111-111111111111', expectedReportRevision: 1, name: '\ud800'.repeat(200), budget: Number.MAX_SAFE_INTEGER, remainder: 991,
      distribution: members.map(m => ({ memberId: m.attackerId, member: m.member,
        shares: 0.0000012345678901234567, amount: 9_007_199_254_740, enabled: true, paid: false })) },
  };
}
for (const [label, name] of [['UTF-8 BMP', '界'.repeat(200)], ['JSON-escaped surrogate', '\ud800'.repeat(200)]]) {
  test(`maximum supported 1000-recipient ${label} full draft round-trips through handler and service`, async () => {
    assert.equal(name.length, 200);
    const { report, body } = supportedDraft(name);
    let writes = 0;
    const handler = createPayoutHandler(async () => actor, async (reportName, faction, mutate) => {
      assert.equal(reportName, body.name);
      assert.equal(faction, actor.factionId);
      // Publish only after the real mutation succeeds, like updatePayoutLocked.
      const payout = mutate(report);
      report.payout = payout; writes++;
      return payout;
    }, () => '2026-10-21T12:00:00.000Z');
    const wire = JSON.stringify(body);
    assert.ok(new TextEncoder().encode(wire).length > limits.SMALL_MUTATION_MAX_BYTES);
    const response = await handler(streamRequest([wire.slice(0, 5000), wire.slice(5000)], '2'));
    assert.equal(response.status, 200);
    const { payout } = await response.json();
    assert.ok(report.payout);
    assert.deepEqual(payout, report.payout);
    assert.equal(writes, 1);
    assert.equal(payout.distribution.length, 1000);
    assert.equal(payout.distribution[999].member, name);
    assert.equal(payout.distribution[999].paid, false);
    assert.equal(payout.distribution[999].paymentRevision, 0);
    assert.deepEqual(payout.distribution[999].paymentHistory, []);
    assert.equal(payout.acceptedById, actor.id);
    assert.equal(payout.remainder, 991);
    const frozen = JSON.stringify(report);
    assert.equal((await handler(streamRequest([wire]))).status, 409);
    assert.equal(JSON.stringify(report), frozen);
    assert.equal(writes, 1);
  });
}
test('payout-specific cap rejects oversized full-row distributions before a report transaction', async () => {
  const cap = limits.PAYOUT_MUTATION_MAX_BYTES;
  assert.ok(Number.isSafeInteger(cap) && cap > limits.SMALL_MUTATION_MAX_BYTES);
  const { body } = supportedDraft('\ud800'.repeat(200));
  // Extra recipients, not arbitrary padding: this exceeds the supported contract.
  while (new TextEncoder().encode(JSON.stringify(body)).length <= cap) body.distribution.push(...body.distribution.slice(0, 100));
  const wire = JSON.stringify(body);
  let writes = 0;
  const handler = createPayoutHandler(async () => actor, async () => { writes++; return {} as any; });
  for (const length of [undefined, '2', String(new TextEncoder().encode(wire).length)]) {
    const response = await handler(streamRequest([wire.slice(0, 7000), wire.slice(7000)], length));
    assert.equal(response.status, 413);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  }
  assert.equal(writes, 0);
  assert.equal(limits.SMALL_MUTATION_MAX_BYTES, 16_384);
});
test('payout body schemas reject invalid report names and malformed input before a transaction', async () => {
  const handler = createPayoutHandler(async () => actor, async () => { throw new Error('must not write'); });
  for (const text of ['{', '[]', '{"name":"../escape"}', JSON.stringify({ name: 'x'.repeat(201) })]) {
    assert.equal((await handler(streamRequest([text]))).status, 400);
  }
});
test('unauthorized payout callers cannot make the server parse a stalled body', async () => {
  for (const [auth, status] of [[null, 401], [{ ...actor, position: 'Member' }, 403], [{ ...actor, factionId: 999 }, 403]] as const) {
    const handler = createPayoutHandler(async () => auth, async () => { throw new Error('must not write'); });
    const request = new Request('https://fixture.test', { method: 'POST', body: new ReadableStream(), duplex: 'half' } as RequestInit);
    assert.equal((await handler(request)).status, status);
    assert.equal(request.bodyUsed, false);
  }
});
