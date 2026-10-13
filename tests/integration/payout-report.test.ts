import test from 'node:test';
import assert from 'node:assert/strict';
import { disposableDatabaseUrl } from '../helpers/dependencies-database';

// This contract runs through real routes/Drizzle/row locks, only against guarded disposable CI Postgres.
test('integrated report/payout routes preserve faction isolation, frozen plans, two-admin confirmations and snapshot source', {
  skip: !process.env.CI_TEST_DATABASE_URL, timeout: 30_000,
}, async () => {
  process.env.NODE_ENV = 'development';
  process.env.JWT_SECRET = 'integration-disposable-signing-key-2026';
  process.env.DATABASE_URL = disposableDatabaseUrl(process.env.CI_TEST_DATABASE_URL);
  const { getPool } = await import('../../src/lib/db');
  const { signJwt } = await import('../../src/lib/jwt');
  const reports = await import('../../src/pages/api/war/reports/index');
  const named = await import('../../src/pages/api/war/reports/[name]');
  const payouts = await import('../../src/pages/api/war/payouts');
  const pool = getPool();
  const name = `integration-contracts-${Date.now()}`;
  const source = { version: 1, from: 1, to: 100, warId: '42', warResult: 'victory' };
  const snapshot = { meta: { ourFactionId: 55523 }, attacks: { members: [1, 2].map(attackerId => ({ attackerId, member: `Member ${attackerId}`, effectiveShares: 1 })) }, warControlsSource: source, unrelated: { keep: true } };
  const actor = { id: 714, name: 'Admin One', factionId: 55523, position: 'Leader' };
  const post = async (handler: any, body: any, identity = actor) => handler({ request: new Request('https://fixture.test/api/war/reports', {
    method: 'POST', headers: { Cookie: `rosharan_jwt=${await signJwt(identity)}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }) }) as Promise<Response>;
  const read = async (factionId: number) => named.GET({ params: { name }, request: new Request('https://fixture.test/api/war/reports/name', {
    headers: { Cookie: `rosharan_jwt=${await signJwt({ ...actor, factionId, position: 'Member' })}` },
  }) } as any) as Promise<Response>;
  const accept = { name, action: 'accept', budget: 10, remainder: 0, distribution: [1, 2].map(memberId => ({ memberId, amount: 5, shares: 1, enabled: true })) };
  try {
    assert.equal((await post(reports.POST, { name, data: snapshot }, { ...actor, position: 'Member' })).status, 403);
    assert.equal((await post(reports.POST, { name, data: snapshot, warResult: 'victory' })).status, 200);
    assert.equal((await read(53765)).status, 404);
    assert.deepEqual((await (await read(55523)).json()).warControlsSource, source);
    assert.equal((await post(payouts.POST, accept, { ...actor, position: 'Member' })).status, 403);
    assert.equal((await post(payouts.POST, accept, { ...actor, factionId: 53765 })).status, 404);
    const accepted = await post(payouts.POST, accept);
    assert.equal(accepted.status, 200); assert.equal((await accepted.json()).payout.acceptedById, actor.id);
    assert.equal((await post(payouts.POST, accept)).status, 409);
    const before = await (await read(55523)).json();
    const remove = async (factionId = actor.factionId) => named.DELETE({ params: { name }, request: new Request('https://fixture.test/api/war/reports/name', { method: 'DELETE', headers: { Cookie: `rosharan_jwt=${await signJwt({ ...actor, factionId })}` } }) } as any) as Promise<Response>;
    const concurrent = await Promise.all([
      post(payouts.POST, { name, action: 'confirm', memberId: 1, expectedRevision: 0 }),
      post(payouts.POST, { name, action: 'confirm', memberId: 2, expectedRevision: 0 }, { ...actor, id: 715, name: 'Admin Two', position: 'Co-leader' }),
      post(reports.POST, { name, data: { ...snapshot, unrelated: { keep: false } }, overwrite: true }),
      remove(),
    ]);
    assert.deepEqual(concurrent.map(response => response.status), [200, 200, 409, 409]);
    const saved = await (await read(55523)).json();
    assert.deepEqual(saved.payout.distribution.map((row: any) => row.paid), [true, true]);
    assert.deepEqual(saved.payout.distribution.map((row: any) => row.paidById), [714, 715]);
    assert.deepEqual(saved.warControlsSource, source); assert.deepEqual(saved.unrelated, { keep: true });
    assert.deepEqual(saved.attacks, before.attacks);
    assert.equal(saved.payout.budget, before.payout.budget); assert.equal(saved.payout.acceptedAt, before.payout.acceptedAt);
    assert.equal((await post(payouts.POST, { name, action: 'confirm', memberId: 1, expectedRevision: 0 })).status, 409);
    assert.equal((await post(reports.POST, { name, data: { ...snapshot, payout: { budget: 1 } }, overwrite: true })).status, 400);
    assert.deepEqual((await (await read(55523)).json()).payout, saved.payout);
    assert.equal((await read(53765)).status, 404);
    assert.equal((await remove()).status, 409);
    assert.deepEqual((await (await read(55523)).json()).payout, saved.payout);
  } finally {
    await pool.query('DELETE FROM reports WHERE name = $1', [name]);
    await pool.end();
  }
});
