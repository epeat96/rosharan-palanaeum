import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPayoutMutation } from '../../src/lib/payout-service';
const store: any = await import('../../src/lib/payout-store.ts').catch(() => ({}));

// Simulates row-level transaction locks, rejecting whole-report writes. No DB connection.
function fixture() {
  let data: any = { provenance: { trust: 'server-generated' }, meta: { ourFactionId: 1 }, attacks: { members: [1, 2].map(attackerId => ({ attackerId, member: `Member ${attackerId}`, effectiveShares: 1 })) }, unrelated: { keep: true } };
  let tail = Promise.resolve(); const queries: string[] = [];
  return {
    get data() { return data; }, queries,
    async connect() {
      let unlock: () => void = () => {}; let original: any; let locked = false;
      return {
        on() {}, off() {},
        async query(config: string | { text: string; values?: any[] }, supplied?: any[]) {
          const sql = typeof config === 'string' ? config : config.text;
          const values = supplied ?? (typeof config === 'string' ? undefined : config.values);
          queries.push(sql);
          if (sql.startsWith('select set_config')) return { rows: [], command: 'SELECT' };
          if (sql === 'BEGIN') return { rows: [], command: 'BEGIN' };
          if (sql.includes('FOR UPDATE')) {
            const previous = tail; tail = new Promise<void>(r => { unlock = r; }); await previous;
            locked = true; original = structuredClone(data);
            assert.deepEqual(values, ['war', 1]);
            return { rows: [{ data: structuredClone(data), snapshot_trust: 'server-generated', archived_at: null }] };
          }
          if (sql.startsWith('UPDATE')) {
            assert.equal(locked, true);
            assert.match(sql, /jsonb_set\(data, '\{payout\}'/);
            assert.deepEqual(values?.slice(0, 2), ['war', 1]);
            data = { ...data, payout: JSON.parse(values![2]) };
            return { rows: [{ data: structuredClone(data), snapshot_trust: 'server-generated', archived_at: null }], rowCount: 1 };
          }
          if (sql === 'COMMIT' || sql === 'ROLLBACK') {
            if (sql === 'ROLLBACK' && locked) data = original;
            unlock(); locked = false; return { rows: [], command: sql };
          }
          throw new Error(`Unexpected SQL: ${sql}`);
        },
        release() { assert.equal(locked, false); },
      };
    },
  };
}
const actor = { id: 99, name: 'Kaladin', factionId: 1, position: 'Leader' };
const update = (pool: any, body: any) => { assert.equal(typeof store.updatePayoutLocked, 'function'); return store.updatePayoutLocked(pool, 'war', 1, (data: any) => applyPayoutMutation(data, body, actor, '2026-10-13T12:00:00.000Z')); };
const accept = (pool: any) => update(pool, { action: 'accept', budget: 10, remainder: 0, distribution: [1, 2].map(memberId => ({ memberId, shares: 1, amount: 5, enabled: true })) });

test('concurrent confirmations for different recipients both survive without replacing report JSON', async () => {
  const pool = fixture(); await accept(pool);
  await Promise.all([1, 2].map(memberId => update(pool, { action: 'confirm', memberId, expectedRevision: 0 })));
  assert.deepEqual(pool.data.payout.distribution.map((r: any) => r.paid), [true, true]);
  assert.deepEqual(pool.data.unrelated, { keep: true });
  assert.equal(pool.queries.filter(q => q.includes('FOR UPDATE')).length, 3);
});
test('concurrent duplicate confirmations return a conflict and rollback without erasing earlier payment', async () => {
  const pool = fixture(); await accept(pool);
  const results = await Promise.allSettled([1, 1].map(memberId => update(pool, { action: 'confirm', memberId, expectedRevision: 0 })));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal((results.find(r => r.status === 'rejected') as PromiseRejectedResult).reason.status, 409);
  assert.equal(pool.data.payout.distribution[0].paymentHistory.length, 1);
  assert.equal(pool.queries.at(-1), 'ROLLBACK');
});
