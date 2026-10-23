import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { legacyRouteFixture } from '../helpers/legacy-route-fixture';

// Opt-in owns a Docker container with ephemeral loopback port, no volumes, dummy
// credentials, and committed migrations. Never reads production DATABASE_URL.
test('financial acceptance persists exact frozen breakdown and enforces fresh authority, tenant and revision fences', {
  skip: process.env.PAYOUT_FINANCIAL_REAL_PG !== '1', timeout: 120000,
}, async t => {
  const fixture = await legacyRouteFixture(t);
  try {
    const { generateSnapshot, sealSnapshot } = await import('../../src/lib/report-snapshot');
    const { snapshotSecret } = await import('../../src/lib/report-runtime');
    const reports = await import('../../src/pages/api/war/reports/index');
    const named = await import('../../src/pages/api/war/reports/[name]');
    const payouts = await import('../../src/pages/api/war/payouts');
    const actor = { id: 99, name: 'Synthetic commander', factionId: 53765, position: 'Commander' };
    const leader = await fixture.session({ ...actor, position: 'Leader' });
    const commander = await fixture.session(actor);
    const member = await fixture.session({ ...actor, id: 100, position: 'Knight' });
    const outsider = await fixture.session({ ...actor, id: 101, factionId: 55523, position: 'Leader' });
    const name = `financial-${randomUUID()}`;
    const snapshot = generateSnapshot([], [], { factionId: 53765, from: 1, to: 100, warId: null, outcome: 'victory', outcomeSource: 'leadership-override', generatedAt: 100, rosterAt: 100,
      roster: [{ id: 1, name: 'Adolin', role: 'Knight' }, { id: 2, name: 'Lift', role: 'Recruit' }], coverage: { status: 'unknown', attacks: 0, revives: 0 } });
    const snapshotToken = await sealSnapshot(snapshot, snapshotSecret);
    const post = (handler: any, body: any, session = commander) => handler({ request: new Request('https://fixture.test/api/war/reports', { method: 'POST', headers: { Cookie: `rosharan_jwt=${session.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
    const read = (session = member) => named.GET({ params: { name }, request: new Request('https://fixture.test/api/war/reports/name', { headers: { Cookie: `rosharan_jwt=${session.token}` } }) } as any);
    const createdResponse = await post(reports.POST, { name, snapshotToken, operation: 'create' }, leader);
    assert.equal(createdResponse.status, 200); const created = await createdResponse.json();
    const body: any = { name, action: 'accept', reportId: created.id, expectedReportRevision: created.revision,
      financial: { version: 1, grossCash: 1000, expensesCash: 100, raBasisPoints: 1000, factionBasisPoints: 2000, factionBaseUsed: 'gross' },
      distribution: [{ memberId: 1, shares: 1, enabled: true, receivesBonus: false, bonusCash: 0 }, { memberId: 2, shares: 0, enabled: true, receivesBonus: true, bonusCash: 7 }] };
    assert.equal((await post(payouts.POST, body, member)).status, 403);
    assert.equal((await post(payouts.POST, body, outsider)).status, 404);
    assert.equal((await post(payouts.POST, { ...body, expectedReportRevision: 2 })).status, 409);
    assert.equal((await post(payouts.POST, { ...body, financial: { ...body.financial, factionBasisPoints: 10000 } })).status, 400);
    const acceptedResponse = await post(payouts.POST, body); assert.equal(acceptedResponse.status, 200);
    const { payout: accepted } = await acceptedResponse.json();
    assert.equal(accepted.budget, 630); assert.equal(accepted.financial.sharePoolCash, 623);
    assert.equal(accepted.financial.factionBaseUsed, 'after-expenses');
    assert.deepEqual(accepted.distribution.map((row: any) => row.amount), [623, 7]);
    const savedResponse = await read(); assert.equal(savedResponse.status, 200);
    assert.deepEqual((await savedResponse.json()).payout, accepted);
    const database = (await fixture.admin.query('SELECT data FROM reports WHERE id=$1', [created.id])).rows[0].data;
    assert.deepEqual(database.payout, accepted);
    assert.equal((await post(payouts.POST, body)).status, 409);
    const paidResponse = await post(payouts.POST, { name, action: 'confirm', memberId: 2, expectedRevision: 0 });
    assert.equal(paidResponse.status, 200); const paid = (await paidResponse.json()).payout;
    assert.deepEqual(paid.financial, accepted.financial); assert.equal(paid.distribution[1].paid, true);
    // Current upstream authority wins over the role in the saved session.
    fixture.authority.set(commander.key, { ...actor, position: 'Bondsmith' });
    assert.equal((await post(payouts.POST, { name, action: 'correct', memberId: 2, expectedRevision: 1, reason: 'Cancelled' })).status, 403);
    assert.deepEqual((await (await read()).json()).payout, paid);
  } finally { await fixture.close(); }
});
