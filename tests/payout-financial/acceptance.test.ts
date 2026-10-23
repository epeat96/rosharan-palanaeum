import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPayoutMutation } from '../../src/lib/payout-service';

const actor = { id: 99, name: 'Kaladin', factionId: 53765, position: 'Commander' };
const report: any = { provenance: { trust: 'server-generated' }, meta: { ourFactionId: 53765 }, attacks: { members: [
  { attackerId: 1, member: 'Adolin', effectiveShares: 1 }, { attackerId: 2, member: 'Lift', effectiveShares: 0 },
] } };
const body: any = { action: 'accept', financial: { version: 1, grossCash: 1000, expensesCash: 100, raBasisPoints: 1000, factionBasisPoints: 2000 }, distribution: [
  { memberId: 1, member: 'Forged', shares: 1, enabled: true, receivesBonus: false, bonusCash: 0 },
  { memberId: 2, shares: 0, enabled: true, receivesBonus: true, bonusCash: 7 },
] };
const apply = (data = report, change = body, identity = actor) => applyPayoutMutation(data, change, identity, '2026-10-23T20:00:00Z');

test('financial acceptance freezes server-validated inputs, authoritative names and reconciled final payouts', () => {
  const plan: any = apply();
  assert.equal(plan.budget, 630); assert.equal(plan.remainder, 0);
  assert.equal(plan.financial.sharePoolCash, 623);
  assert.equal(plan.financial.factionBaseUsed, 'after-expenses');
  assert.deepEqual(plan.distribution.map((row: any) => [row.member, row.baseAmountCash, row.bonusCash, row.amount, row.paid]), [
    ['Adolin', 623, 0, 623, false], ['Lift', 0, 7, 7, false],
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(plan)), plan);
  assert.equal(plan.acceptedById, 99);
  assert.equal(report.payout, undefined);
});

test('financial acceptance preserves supported base overrides and prevents conflicting submitted totals', () => {
  const draft = { ...body, distribution: [{ ...body.distribution[0], baseAmountOverrideCash: 600 }, body.distribution[1]] };
  const plan: any = apply(report, draft);
  assert.equal(plan.remainder, 23);
  assert.equal(plan.distribution[0].amount, 600);
  for (const extra of [{ budget: 631 }, { remainder: 1 }, { distribution: [{ ...body.distribution[0], amount: 624 }, body.distribution[1]] }]) {
    assert.throws(() => apply(report, { ...body, ...extra }), (e: any) => e.status === 400);
  }
});

test('financial server boundary rejects arbitrary recipients, paid flags, impossible bonus flags and forged RA', () => {
  for (const distribution of [
    [{ ...body.distribution[0], memberId: 999 }], [body.distribution[0], body.distribution[0]],
    [{ ...body.distribution[0], paid: true }], [{ ...body.distribution[1], enabled: false }],
    [{ ...body.distribution[1], receivesBonus: false }],
  ]) assert.throws(() => apply(report, { ...body, distribution }), (e: any) => e.status === 400);
  assert.throws(() => apply({ ...report, meta: { ourFactionId: 55523 } }, body, { ...actor, factionId: 55523 }), (e: any) => e.status === 400 && /RA/.test(e.message));
  assert.throws(() => apply({ ...report, meta: { ourFactionId: 55523 } }), (e: any) => e.status === 403);
});

test('payment metadata changes retain frozen financial breakdown and accepted plans cannot be recalculated', () => {
  const plan: any = apply();
  const paid: any = apply({ ...report, payout: plan }, { action: 'confirm', memberId: 2, expectedRevision: 0 });
  assert.deepEqual(paid.financial, plan.financial);
  assert.equal(paid.distribution[1].paid, true);
  assert.equal(plan.distribution[1].paid, false);
  assert.throws(() => apply({ ...report, payout: paid }), (e: any) => e.status === 409);
  const corrected: any = apply({ ...report, payout: paid }, { action: 'correct', memberId: 2, expectedRevision: 1, reason: 'Cancelled' });
  assert.deepEqual(corrected.financial, plan.financial);
  assert.equal(corrected.distribution[1].paymentRevision, 2);
});

test('trusted direct-budget compatibility creates no invented financial history', () => {
  const legacy: any = apply(report, { action: 'accept', budget: 11, remainder: 1, distribution: [ { memberId: 1, shares: 1, amount: 10, enabled: true } ] });
  assert.equal(legacy.financial, undefined);
  assert.equal(legacy.budget, 11);
  assert.deepEqual(apply({ ...report, payout: legacy }, { action: 'confirm', memberId: 1, expectedRevision: 0 }).budget, 11);
});
