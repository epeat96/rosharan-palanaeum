import test from 'node:test';
import assert from 'node:assert/strict';
import { legacyRouteFixture } from '../helpers/legacy-route-fixture';

// Handler integration, not a listening HTTP server. The production browser
// suite owns real transport at both bases; this owns concurrent PG/session cases.
const enabled = process.env.RUN_PAYOUT_ROUTES_POSTGRES === '1';
test('migrated PostgreSQL payout route uses revocable sessions, saved revisions and concurrent payment history', {
  skip: enabled ? false : 'Set RUN_PAYOUT_ROUTES_POSTGRES=1 to create a fresh Docker/Postgres fixture', timeout: 60000,
}, async t => {
  const fixture = await legacyRouteFixture(t);
  const pool = fixture.admin;
  try {
    const { POST } = await import('../../src/pages/api/war/payouts');
    const { generateSnapshot } = await import('../../src/lib/report-snapshot');
    const { ReportStore } = await import('../../src/lib/report-store');
    const actor = { id: 99, name: 'Kaladin', factionId: 55523, position: 'Leader' };
    const leader = await fixture.session(actor);
    const second = await fixture.session({ ...actor, id: 100, name: 'Second leader' });
    const member = await fixture.session({ ...actor, position: 'Member' });
    const otherFaction = await fixture.session({ ...actor, factionId: 53765 });
    const name = 'migrated-payout-route';
    const snapshot = generateSnapshot([], [], { factionId: 55523, from: 1, to: 100, warId: null,
      outcome: 'victory', outcomeSource: 'leadership-override', generatedAt: 100, rosterAt: 100,
      roster: [1, 2].map(id => ({ id, name: `Member ${id}`, role: 'Recruit' })), coverage: { status: 'unknown', attacks: 0, revives: 0 } });
    const savedReport = await new ReportStore(pool).save(actor, { operation: 'create', name, snapshot });
    await pool.query("UPDATE reports SET data=jsonb_set(data,'{other}','\"preserved\"') WHERE id=$1", [savedReport.id]);
    const body = { name, action: 'accept', reportId: savedReport.id, expectedReportRevision: savedReport.revision,
      budget: 11, remainder: 1, distribution: [1, 2].map(memberId => ({ memberId, amount: 5, shares: 1, enabled: true })) };
    const request = (body: unknown, token: string | null = leader.token) => POST({ request: new Request('https://fixture.test/api/war/payouts', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Cookie: `rosharan_jwt=${token}` } : {}) },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }) } as any) as Promise<Response>;
    assert.equal((await request(body, null)).status, 401);
    assert.equal((await request(body, member.token)).status, 403);
    assert.equal((await request(body, otherFaction.token)).status, 404, 'other family faction cannot find this report');
    assert.equal((await request({ ...body, name: `${name}-missing` })).status, 404);
    assert.equal((await request('{')).status, 400);
    assert.equal((await request({ ...body, reportId: undefined })).status, 400);
    assert.equal((await request({ ...body, expectedReportRevision: 2 })).status, 409);
    assert.equal((await request({ ...body, budget: -1 })).status, 400);
    const accepted = await request(body); assert.equal(accepted.status, 200);
    assert.equal((await accepted.json()).payout.acceptedById, 99);
    assert.equal((await request(body)).status, 409);
    const confirms = await Promise.all([leader, second].map((session, index) => request({ name, action: 'confirm', memberId: index + 1, expectedRevision: 0 }, session.token)));
    assert.deepEqual(confirms.map(response => response.status), [200, 200]);
    assert.equal((await request({ name, action: 'confirm', memberId: 1, expectedRevision: 0 })).status, 409);
    const corrections = await Promise.all([leader, second].map(session => request({ name, action: 'correct', memberId: 1, expectedRevision: 1, reason: 'Cancelled transfer' }, session.token)));
    assert.deepEqual(corrections.map(response => response.status).sort(), [200, 409]);
    const saved = (await pool.query('SELECT data FROM reports WHERE id=$1', [savedReport.id])).rows[0].data;
    assert.deepEqual(saved.payout.distribution.map((row: any) => row.paid), [false, true]);
    assert.deepEqual(saved.payout.distribution.map((row: any) => row.paymentRevision), [2, 1]);
    assert.deepEqual(saved.payout.distribution[0].paymentHistory.map((event: any) => event.action), ['confirm', 'correct']);
    assert.equal(saved.payout.distribution[0].paymentHistory[1].reason, 'Cancelled transfer');
    assert.equal(saved.payout.distribution[1].paidById, 100);
    assert.deepEqual(saved.attacks, snapshot.attacks); assert.deepEqual(saved.provenance, snapshot.provenance);
    assert.equal(saved.other, 'preserved'); assert.equal(saved.payout.budget, 11);
    await leader.revoke();
    assert.equal((await request(body)).status, 401, 'deleted/revoked database session cannot authorize a signed JWT');
  } finally { await fixture.close(); }
});
