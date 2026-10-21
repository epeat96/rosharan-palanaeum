import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPayoutHandler } from '../../src/lib/payout-handler';
import { updatePayoutLocked } from '../../src/lib/payout-store';
import { ReportStore } from '../../src/lib/report-store';
import { generateSnapshot } from '../../src/lib/report-snapshot';
import { disposablePostgres } from '../db-transactions/disposable-postgres';
const actor = { id: 99, name: 'Synthetic leader', factionId: 55523, position: 'Leader' };
const binding = { reportId: '11111111-1111-4111-8111-111111111111', expectedReportRevision: 1 };
const draft = { action: 'accept', name: 'Same name', ...binding, budget: 100, remainder: 0, distribution: [{ memberId: 7, shares: 1, enabled: true, amount: 100 }] };
const request = (body: unknown) => new Request('https://fixture.invalid/api/war/payouts', { method: 'POST', body: JSON.stringify(body) });

test('acceptance refuses missing or malformed saved identity before accessing storage', async () => {
  for (const invalid of [{ reportId: undefined }, { reportId: 'name-only' }, { expectedReportRevision: undefined }, { expectedReportRevision: 0 }, { expectedReportRevision: 1.5 }, { expectedReportRevision: '1' }]) {
    let accessed = false;
    const handler = createPayoutHandler(async () => actor, async () => { accessed = true; return {} as any; });
    const response = await handler(request({ ...draft, ...invalid }));
    assert.equal(response.status, 400); assert.equal(accessed, false);
  }
});

// Removing either locked identity comparison permits a stale allocation to freeze
// a replacement; removing the row lock breaks one of the deterministic races.
test('real ReportStore replacements and payout acceptance bind both UUID and report revision under the same lock', { skip: process.env.FINAL_REVIEW_REAL_PG !== '1', timeout: 60000 }, async t => {
  const fixture = await disposablePostgres();
  const pool = fixture.admin, store = new ReportStore(pool);
  const make = (from = 100) => generateSnapshot([], [], { factionId: actor.factionId, from, to: from + 100, warId: null, outcome: 'victory', outcomeSource: 'leadership-override', generatedAt: 200, rosterAt: 200, roster: [{ id: 7, name: 'Synthetic member', role: 'Recruit' }], coverage: { status: 'unknown', attacks: 0, revives: 0 } });
  const route = (connectionPool: any = pool) => createPayoutHandler(async () => actor, (name, faction, mutate, expected?: any) => updatePayoutLocked(connectionPool, name, faction, mutate, expected));
  const create = async () => { const name = `fixture-${randomUUID()}`; return store.save(actor, { operation: 'create', name, snapshot: make() }); };
  const accept = (saved: any) => ({ ...draft, name: saved.name, reportId: saved.id, expectedReportRevision: saved.revision });
  function holdNextLock() {
    let acquired!: () => void, release!: () => void;
    const locked = new Promise<void>(r => acquired = r), gate = new Promise<void>(r => release = r);
    const gated = { async connect() {
      const client = await pool.connect(); let held = false;
      return { on: client.on.bind(client), off: client.off.bind(client), release: client.release.bind(client), async query(...args: any[]) {
        const result = await (client.query as any)(...args);
        const sql = typeof args[0] === 'string' ? args[0] : args[0].text;
        if (!held && sql.includes('FROM reports') && sql.includes('FOR UPDATE')) { held = true; acquired(); await gate; }
        return result;
      } };
    } };
    return { gated, locked, release: () => release() };
  }
  try {
    await t.test('replacement wins: stale UUID/revision cannot mutate or freeze current snapshot', async () => {
      const saved = await create(); const displayed = await store.load(actor.factionId, saved.id);
      assert.equal(displayed.report.revision, 1);
      await store.save(actor, { operation: 'replace', id: saved.id, name: saved.name, expectedRevision: 1, snapshot: make(300) });
      for (const body of [accept(saved), { ...accept(saved), expectedReportRevision: 2, reportId: randomUUID() }]) {
        const response = await route()(request(body)); assert.equal(response.status, 409); assert.match(await response.text(), /reload/i);
        assert.equal((await store.load(actor.factionId, saved.id)).payout, undefined);
      }
      await store.save(actor, { operation: 'replace', id: saved.id, name: saved.name, expectedRevision: 2, snapshot: make(500) });
      const current = await store.load(actor.factionId, saved.id);
      assert.equal((await route()(request(accept(current.report)))).status, 200);
      const frozen = await store.load(actor.factionId, saved.id);
      assert.equal(frozen.provenance.from, 500); assert.equal(frozen.payout.distribution[0].member, 'Synthetic member');
      await assert.rejects(store.save(actor, { operation: 'replace', id: saved.id, name: saved.name, expectedRevision: 3, snapshot: make(700) }), { status: 409 });
      // Legacy payment envelope still works, even after report metadata changes.
      await store.archive(actor, saved.id, 3, true);
      assert.equal((await route()(request({ name: saved.name, action: 'confirm', memberId: 7, expectedRevision: 0 }))).status, 200);
      assert.equal((await route()(request({ name: saved.name, action: 'correct', memberId: 7, expectedRevision: 1, reason: 'Synthetic correction' }))).status, 200);
      const final = await store.load(actor.factionId, saved.id);
      assert.equal(final.payout.distribution[0].paymentRevision, 2); assert.equal(final.payout.distribution[0].paymentHistory.length, 2);
    });
    await t.test('faction/name scope still denies cross-faction binding', async () => {
      const saved = await create(); await pool.query('UPDATE reports SET faction_id=53765 WHERE id=$1', [saved.id]);
      assert.equal((await route()(request(accept(saved)))).status, 404);
      assert.equal((await pool.query('SELECT data FROM reports WHERE id=$1', [saved.id])).rows[0].data.payout, undefined);
    });
    await t.test('accept-first lock order freezes reviewed revision and rejects replacement', async () => {
      const saved = await create(), lock = holdNextLock();
      const accepting = route(lock.gated)(request(accept(saved))); await lock.locked;
      const replacing = store.save(actor, { operation: 'replace', id: saved.id, name: saved.name, expectedRevision: 1, snapshot: make(300) });
      lock.release(); assert.equal((await accepting).status, 200); await assert.rejects(replacing, { status: 409 });
      assert.equal((await store.load(actor.factionId, saved.id)).provenance.from, 100);
    });
    await t.test('replace-first lock order rejects stale waiting acceptance without payout', async () => {
      const saved = await create(), lock = holdNextLock();
      const replacing = new ReportStore({ ...lock.gated, query: pool.query.bind(pool) } as any).save(actor, { operation: 'replace', id: saved.id, name: saved.name, expectedRevision: 1, snapshot: make(300) });
      await lock.locked; const accepting = route()(request(accept(saved))); lock.release(); await replacing;
      assert.equal((await accepting).status, 409); const current = await store.load(actor.factionId, saved.id);
      assert.equal(current.report.revision, 2); assert.equal(current.payout, undefined);
    });
  } finally { await fixture.close(); }
});
