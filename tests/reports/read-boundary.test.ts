import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSnapshot, readSnapshot, ReportError } from '../../src/lib/report-snapshot';
import { createReportHandlers } from '../../src/lib/report-handler';
import { ReportStore } from '../../src/lib/report-store';

const optionalFields = [
  'defensiveHosps', 'defensiveRevives', 'offensiveRevives', 'avgFairFight',
  'avgFairFightLosses', 'retaliationHits', 'groupAttacks', 'overseasAttacks',
  'chainBonusHits', 'mugs', 'stalemates',
] as const;
const badJsonValues = [
  ['object', { bad: 'object' }],
  ['non-coercible object', { toString: null, valueOf: null }],
  ['empty array', []], ['numeric array', [1]],
  ['empty string', ''], ['numeric string', '1'], ['text string', 'bad'],
  ['null', null], ['true', true], ['false', false],
] as const;
const source = {
  factionId: 55523, from: 100, to: 200, warId: null,
  outcome: 'unknown' as const, outcomeSource: 'unspecified' as const,
  roster: [{ id: 7, name: 'Saved Member', role: 'Recruit' }],
  rosterAt: 150, generatedAt: 200,
  coverage: { status: 'unknown' as const, attacks: 0, revives: 0 },
};
const snapshot = generateSnapshot([], [], source);
const payout = {
  budget: 10, remainder: 0, acceptedBy: 'Historical Leader', acceptedAt: 'then',
  distribution: [{ memberId: 7, amount: 10, paid: true, paymentRevision: 1,
    paymentHistory: [{ paid: true, at: 'then', by: 'Historical Leader' }] }],
};
function legacyReport() {
  const report: any = structuredClone(snapshot);
  delete report.provenance;
  delete report.accolades;
  report.payout = structuredClone(payout);
  return report;
}
const malformedReport = (error: unknown) => error instanceof ReportError && error.status === 422;

test('every optional attack metric rejects present nonnumeric JSON with typed 422 before legacy accolades', async t => {
  for (const field of optionalFields) {
    for (const [label, value] of badJsonValues) {
      await t.test(`${field}: ${label}`, () => {
        const report = legacyReport();
        // Round-trip the exact JSON shapes old saved reports could contain.
        report.attacks.members[0][field] = JSON.parse(JSON.stringify(value));
        const before = structuredClone(report);
        assert.throws(() => readSnapshot(report, 55523, false), malformedReport);
        assert.deepEqual(report, before);
      });
    }
  }
});

test('optional attack metrics reject nonfinite numbers and malformed trusted metrics', async t => {
  for (const field of optionalFields) {
    for (const value of [NaN, Infinity, -Infinity]) {
      await t.test(`${field}: ${value}`, () => {
        const report = legacyReport();
        report.attacks.members[0][field] = value;
        assert.throws(() => readSnapshot(report, 55523, false), malformedReport);
      });
    }
    await t.test(`${field}: trusted object`, () => {
      const report: any = structuredClone(snapshot);
      report.attacks.members[0][field] = { bad: 'object' };
      assert.throws(() => readSnapshot(report, 55523, true), malformedReport);
    });
  }
});

test('missing and finite numeric legacy metrics remain readable without trust promotion or payout mutation', async t => {
  for (const field of optionalFields) {
    for (const value of [undefined, 0, 1, 1.5, -1]) {
      await t.test(`${field}: ${value === undefined ? 'absent' : value}`, () => {
        const report = legacyReport();
        if (value === undefined) delete report.attacks.members[0][field];
        else report.attacks.members[0][field] = value;
        const before = structuredClone(report);
        const result: any = readSnapshot(report, 55523, false);
        assert.equal(result.attacks.members[0][field], value === undefined ? 0 : value);
        assert.equal(result.provenance.trust, 'legacy-unverified');
        assert.deepEqual(result.payout, payout);
        assert.deepEqual(report, before);
      });
    }
  }
  const report = legacyReport();
  for (const field of optionalFields) delete report.attacks.members[0][field];
  const result = readSnapshot(report, 55523, false);
  for (const field of optionalFields) assert.equal(result.attacks.members[0][field], 0);
  assert.equal(result.provenance.trust, 'legacy-unverified');
  assert.deepEqual((result as any).payout, payout);
  // A legacy storage column must still override spoofed JSON provenance.
  const spoofed = readSnapshot(snapshot, 55523, false);
  assert.equal(spoofed.provenance.trust, 'legacy-unverified');
  assert.deepEqual(readSnapshot(snapshot, 55523, true), snapshot);
});

test('saved object metrics produce HTTP 422 through the real store read and handler guard', async t => {
  const id = '12345678-1234-4234-8234-123456789abc';
  const actor = { id: 99, name: 'Leader', factionId: 55523, position: 'Leader' };
  for (const field of optionalFields) {
    for (const [label, value] of badJsonValues.slice(0, 2)) {
      await t.test(`${field}: ${label}`, async () => {
        const report = legacyReport();
        report.attacks.members[0][field] = JSON.parse(JSON.stringify(value));
        const row = { id, name: 'Saved War', revision: 1, data: report,
          snapshot_trust: 'legacy-unverified', war_result: 'unknown' };
        const before = structuredClone(row);
        // Only the storage I/O is synthetic; load, readSnapshot and the HTTP guard are real.
        const store = new ReportStore({ query: async () => ({ rows: [row] }) } as any);
        const handlers = createReportHandlers({
          auth: async () => actor, freshAuth: async () => actor, key: async () => null,
          store, secret: new Uint8Array(32).fill(7), live: async () => snapshot,
        });
        const response = await handlers.load(new Request(`https://app.test/api/war/reports/id/${id}`), id);
        assert.equal(response.status, 422);
        const body = await response.json();
        assert.match(body.error, /Saved report is malformed/);
        assert.equal(body.requestId, response.headers.get('X-Request-Id'));
        assert.deepEqual(row, before);
      });
    }
  }
});
