import test from 'node:test';
import assert from 'node:assert/strict';

const service: any = await import('../../src/lib/payout-service.ts').catch(() => ({}));
const client: any = await import('../../src/lib/payout-client.ts').catch(() => ({}));
const actor = { id: 99, name: 'Kaladin', factionId: 1, position: 'Leader' };
const report = { provenance: { trust: 'server-generated' }, meta: { ourFactionId: 1 }, attacks: { members: [
  { attackerId: 1, member: 'Adolin', effectiveShares: 1 },
  { attackerId: 2, member: 'Shallan', effectiveShares: 1 },
  { attackerId: 3, member: 'Inactive', effectiveShares: 0 },
] }, unrelated: { preserved: true } };
const row = (memberId = 1, amount = 5) => ({ memberId, member: 'Forged', shares: 1, enabled: true, amount, paid: false });
const apply = (data: any, body: any) => { assert.equal(typeof service.applyPayoutMutation, 'function'); return service.applyPayoutMutation(data, body, actor, '2026-10-13T12:00:00.000Z'); };
const accept = () => apply(report, { action: 'accept', budget: 11, distribution: [row(1), row(2)], remainder: 1 });

test('plans reconcile explicit remainder and derive names/actor/time from server', () => {
  const plan = accept();
  assert.equal(plan.remainder, 1);
  assert.equal(plan.distribution[0].member, 'Adolin');
  assert.equal(plan.acceptedById, 99);
  assert.equal(plan.acceptedAt, '2026-10-13T12:00:00.000Z');
});
test('invalid budget, amounts, recipients, shares, enabled rules and reconciliation rejected', () => {
  for (const change of [
    { budget: -1 }, { budget: Infinity }, { budget: NaN }, { budget: Number.MAX_SAFE_INTEGER + 1 }, { budget: 1.5 },
    { distribution: [row(1, -1)] }, { distribution: [row(1, Infinity)] }, { distribution: [row(1, 0.5)] },
    { distribution: [row(1), row(1)] }, { distribution: [row(3)] }, { distribution: [row(77)] },
    { distribution: [{ ...row(), enabled: false }] }, { distribution: [{ ...row(), shares: Infinity }] },
    { distribution: [{ ...row(), paid: true }] }, { distribution: [row(1, 12)] }, { remainder: 0 },
  ]) assert.throws(() => apply(report, { action: 'accept', budget: 11, distribution: [row(1), row(2)], remainder: 1, ...change }), (e: any) => e.status === 400);
});
test('accepted plans are frozen and client cannot forge paid metadata', () => {
  const plan = accept();
  assert.throws(() => apply({ ...report, payout: plan }, { action: 'accept', budget: 1, distribution: [] }), (e: any) => e.status === 409);
  const paid = apply({ ...report, payout: plan }, { action: 'confirm', memberId: 1, expectedRevision: 0, paidBy: 'Impostor' });
  assert.equal(paid.distribution[0].paidBy, 'Kaladin');
  assert.equal(paid.distribution[0].paidById, 99);
  assert.equal(paid.distribution[0].paidAt, '2026-10-13T12:00:00.000Z');
  assert.equal(paid.distribution[0].paymentRevision, 1);
  assert.equal(plan.distribution[0].paid, false);
});
test('duplicate/stale confirmations rejected and corrections require audited reasons', () => {
  const paid = apply({ ...report, payout: accept() }, { action: 'confirm', memberId: 1, expectedRevision: 0 });
  assert.throws(() => apply({ ...report, payout: paid }, { action: 'confirm', memberId: 1, expectedRevision: 0 }), (e: any) => e.status === 409);
  assert.throws(() => apply({ ...report, payout: paid }, { action: 'correct', memberId: 1, expectedRevision: 1, reason: '  ' }), (e: any) => e.status === 400);
  const corrected = apply({ ...report, payout: paid }, { action: 'correct', memberId: 1, expectedRevision: 1, reason: 'Transfer was cancelled' });
  assert.equal(corrected.distribution[0].paid, false);
  assert.equal(corrected.distribution[0].paidBy, 'Kaladin');
  assert.equal(corrected.distribution[0].paymentHistory.length, 2);
  assert.deepEqual(corrected.distribution[0].paymentHistory[1], { action: 'correct', actorId: 99, actor: 'Kaladin', at: '2026-10-13T12:00:00.000Z', reason: 'Transfer was cancelled' });
});
test('every rejected HTTP response and malformed success remains a failure', async () => {
  assert.equal(typeof client.submitPayoutMutation, 'function');
  for (const status of [401, 403, 404, 409]) {
    await assert.rejects(client.submitPayoutMutation(async () => new Response(JSON.stringify({ error: 'Please retry' }), { status }), {}), /Please retry/);
  }
  const unknownOutcome = (error: unknown) => {
    assert.ok(error instanceof client.PayoutMutationError);
    assert.equal((error as any).requiresReload, true);
    assert.match((error as Error).message, /outcome could not be verified/i);
    assert.doesNotMatch((error as Error).message, /Please retry|offline|not persisted/);
    return true;
  };
  await assert.rejects(client.submitPayoutMutation(async () => Response.json({ error: 'Please retry' }, { status: 500 }), {}), unknownOutcome);
  await assert.rejects(client.submitPayoutMutation(async () => { throw new Error('offline'); }, {}), unknownOutcome);
  await assert.rejects(client.submitPayoutMutation(async () => new Response('{}'), {}), unknownOutcome);
  assert.deepEqual(await client.submitPayoutMutation(async () => new Response(JSON.stringify({ ok: true, payout: accept() })), {}), accept());
});
test('pending duplicate mutations share no extra request and failures permit retry', async () => {
  assert.equal(typeof client.createPayoutMutationGate, 'function');
  const gate = client.createPayoutMutationGate(); let calls = 0; let release!: () => void;
  const pending = gate.run('1', async () => { calls++; await new Promise<void>(r => { release = r; }); });
  await gate.run('1', async () => { calls++; }); assert.equal(calls, 1); release(); await pending;
  await assert.rejects(gate.run('1', async () => { throw new Error('failed'); }));
  await gate.run('1', async () => { calls++; }); assert.equal(calls, 2);
});
test('payout controls use verified capability and fail closed on rejected/missing authorization', async () => {
  assert.equal(typeof client.loadPayoutCapability, 'function');
  assert.equal(await client.loadPayoutCapability(async () => new Response('{"can_manage_payouts":true}')), true);
  for (const body of ['{}', '{"can_manage_payouts":false}', '{"can_manage_payouts":"true"}']) {
    assert.equal(await client.loadPayoutCapability(async () => new Response(body)), false);
  }
  await assert.rejects(client.loadPayoutCapability(async () => new Response('{}', { status: 401 })));
});
test('legacy accepted plans with over-budget or invalid allocations cannot authorize confirmation', () => {
  const valid = accept();
  for (const payout of [
    { ...valid, budget: 4 }, { ...valid, budget: Infinity }, { ...valid, remainder: -1 },
    { ...valid, distribution: [valid.distribution[0], valid.distribution[0]] },
  ]) assert.throws(() => apply({ ...report, payout }, { action: 'confirm', memberId: 1, expectedRevision: 0 }), (e: any) => e.status === 400);
});
