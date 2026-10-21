import test from 'node:test';
import assert from 'node:assert/strict';
const api: any = await import('../../src/lib/payout-handler.ts').catch(() => ({}));
const request = (body: any) => new Request('http://localhost/api/war/payouts', { method: 'POST', body: JSON.stringify(body) });
const actor = { id: 99, name: 'Kaladin', factionId: 55523, position: 'Leader' };
const report = { provenance: { trust: 'server-generated' }, meta: { ourFactionId: 55523 }, attacks: { members: [{ attackerId: 1, member: 'Adolin', effectiveShares: 1 }] } };
const body = { name: 'war', action: 'accept', reportId: '11111111-1111-4111-8111-111111111111', expectedReportRevision: 1, budget: 10, remainder: 0, distribution: [{ memberId: 1, shares: 1, amount: 10, enabled: true }] };
const handler = (auth: any, update: any) => { assert.equal(typeof api.createPayoutHandler, 'function'); return api.createPayoutHandler(async () => auth, update, () => '2026-10-13T12:00:00.000Z'); };

test('payout HTTP authorization rejects unauthenticated, member and non-Rosharan actors before storage', async () => {
  for (const [auth, status] of [[null, 401], [{ ...actor, position: 'Member' }, 403], [{ ...actor, factionId: 999 }, 403]] as const) {
    const response = await handler(auth, () => { assert.fail('Must not access DB'); })(request(body));
    assert.equal(response.status, status);
  }
});
test('payout handler derives faction and actor from auth rather than request body', async () => {
  const response = await handler(actor, async (name: string, faction: number, mutate: any, expected: any) => {
    assert.equal(name, 'war'); assert.equal(faction, 55523); assert.deepEqual(expected, { reportId: body.reportId, expectedReportRevision: 1 }); return mutate(report);
  })(request({ ...body, factionId: 999, paidBy: 'Forged' }));
  assert.equal(response.status, 200);
  const result = await response.json(); assert.equal(result.ok, true); assert.equal(result.payout.acceptedBy, 'Kaladin');
});
test('malformed request and invalid mutation return 400; storage errors are generic 500', async () => {
  const route = handler(actor, async (_: any, __: any, mutate: any) => mutate(report));
  assert.equal((await route(new Request('http://localhost', { method: 'POST', body: '{' }))).status, 400);
  assert.equal((await route(request(null))).status, 400);
  assert.equal((await route(request({ ...body, budget: -10 }))).status, 400);
  const failure = await handler(actor, () => { throw new Error('secret connection string'); })(request(body));
  assert.equal(failure.status, 500); assert.doesNotMatch(await failure.text(), /secret/);
});

test('shared payout policy rejects malformed trusted actor records before storage', async () => {
  for (const auth of [{ ...actor, id: 0 }, { ...actor, id: NaN }, { ...actor, name: '' }]) {
    const response = await handler(auth, () => { assert.fail('Invalid identity must never reach storage'); })(request(body));
    assert.equal(response.status, 403);
  }
});
