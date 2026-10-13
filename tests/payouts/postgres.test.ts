import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { updatePayoutLocked } from '../../src/lib/payout-store';
import { applyPayoutMutation } from '../../src/lib/payout-service';

// Explicitly opt in to this disposable fixture only; never use DATABASE_URL.
const fixtureUrl = process.env.PAYOUT_TEST_DATABASE_URL;
test('Postgres row locks preserve concurrent payments, conflicts and unrelated report JSON', { skip: !fixtureUrl }, async () => {
  assert.equal(fixtureUrl, 'postgresql://postgres:payout_fixture_dummy@127.0.0.1:55406/payout_fixture');
  const pool = new pg.Pool({ connectionString: fixtureUrl });
  try {
    await pool.query('CREATE TABLE IF NOT EXISTS reports (name text NOT NULL, faction_id bigint NOT NULL, data jsonb, PRIMARY KEY (name, faction_id))');
    const name = `payout-test-${Date.now()}`;
    const report = { meta: { ourFactionId: 55523 }, attacks: { members: [1, 2].map(attackerId => ({ attackerId, member: `Member ${attackerId}`, effectiveShares: 1 })) }, unrelated: { keep: true } };
    const actor = { id: 99, name: 'Kaladin', factionId: 55523, position: 'Leader' };
    await pool.query('INSERT INTO reports VALUES ($1, $2, $3)', [name, 55523, JSON.stringify(report)]);
    const mutate = (body: any) => updatePayoutLocked(pool, name, 55523, data => applyPayoutMutation(data, body, actor, new Date().toISOString()));
    await mutate({ action: 'accept', budget: 10, remainder: 0, distribution: [1, 2].map(memberId => ({ memberId, amount: 5, shares: 1, enabled: true })) });
    await Promise.all([1, 2].map(memberId => mutate({ action: 'confirm', memberId, expectedRevision: 0 })));
    let data = (await pool.query('SELECT data FROM reports WHERE name = $1', [name])).rows[0].data;
    assert.deepEqual(data.payout.distribution.map((r: any) => r.paid), [true, true]);
    assert.deepEqual(data.unrelated, { keep: true });
    const corrections = await Promise.allSettled([1, 1].map(memberId => mutate({ action: 'correct', memberId, expectedRevision: 1, reason: 'Cancelled transfer' })));
    assert.equal(corrections.filter(r => r.status === 'fulfilled').length, 1);
    assert.equal((corrections.find(r => r.status === 'rejected') as PromiseRejectedResult).reason.status, 409);
    data = (await pool.query('SELECT data FROM reports WHERE name = $1', [name])).rows[0].data;
    assert.equal(data.payout.distribution[0].paymentHistory.length, 2);
    assert.equal(data.payout.distribution[1].paid, true);
    await pool.query('DELETE FROM reports WHERE name = $1', [name]);
  } finally { await pool.end(); }
});
