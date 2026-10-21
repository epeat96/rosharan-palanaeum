import test from 'node:test';
import assert from 'node:assert/strict';
import { disposablePostgres } from '../db-transactions/disposable-postgres';
import { generateSnapshot } from '../../src/lib/report-snapshot';
import { ReportStore } from '../../src/lib/report-store';
import { updatePayoutLocked } from '../../src/lib/payout-store';
import { applyPayoutMutation } from '../../src/lib/payout-service';

// Explicitly opt in to this disposable fixture only; never use DATABASE_URL.
const enabled = process.env.RUN_PAYOUT_POSTGRES === '1';
test('Postgres row locks preserve concurrent payments, conflicts and unrelated report JSON', { skip: enabled ? false : 'Set RUN_PAYOUT_POSTGRES=1 to create a fresh Docker/Postgres fixture', timeout: 60000 }, async () => {
  const fixture = await disposablePostgres();
  const pool = fixture.admin;
  try {
    const name = `payout-test-${Date.now()}`;
    const actor = { id: 99, name: 'Kaladin', factionId: 55523, position: 'Leader' };
    const snapshot = generateSnapshot([], [], { factionId: 55523, from: 1, to: 100, warId: null,
      outcome: 'victory', outcomeSource: 'leadership-override', generatedAt: 100, rosterAt: 100,
      roster: [1, 2].map(id => ({ id, name: `Member ${id}`, role: 'Recruit' })), coverage: { status: 'unknown', attacks: 0, revives: 0 } });
    await new ReportStore(pool).save(actor, { operation: 'create', name, snapshot });
    await pool.query("UPDATE reports SET data=jsonb_set(data,'{unrelated}','{\"keep\":true}') WHERE name=$1", [name]);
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
  } finally { await fixture.close(); }
});
