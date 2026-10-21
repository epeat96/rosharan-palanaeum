import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSnapshot, sealSnapshot, openSnapshot, readSnapshot, overrideOutcome } from '../../src/lib/report-snapshot';
import { WAR_CONFIG } from '../../src/lib/warConfig';
const source = { factionId: 55523, from: 100, to: 200, roster: [{ id: 7, name: 'Frozen Name', role: 'Recruit' }], rosterAt: 150, generatedAt: 200, warId: null, outcome: 'unknown' as const, outcomeSource: 'unspecified' as const, coverage: { status: 'unknown' as const, attacks: 0, revives: 0 } };
const secret = new Uint8Array(32).fill(7);
test('snapshot freezes roster/config/accolades and omits unbounded events', async () => {
  const report = generateSnapshot([], [], source);
  assert.equal(report.attacks.members[0].member, 'Frozen Name');
  assert.equal(report.attacks.members[0].rank, 'Recruit');
  const saved = JSON.parse(JSON.stringify(report));
  source.roster[0].name = 'Current Name';
  const oldFloor = WAR_CONFIG.rankFloors.Recruit;
  try { WAR_CONFIG.rankFloors.Recruit = 0.1; assert.deepEqual(readSnapshot(saved, 55523), saved); }
  finally { WAR_CONFIG.rankFloors.Recruit = oldFloor; source.roster[0].name = 'Frozen Name'; }
  assert.deepEqual(report.attacks.raw, []);
  assert.equal(report.provenance.scoring.config.tiers.at(-1)?.minDeviation, null);
  assert.equal(report.provenance.coverage.status, 'unknown');
});
test('signed faction-bound snapshots reject hand-edited members, foreign faction and expired tokens', async () => {
  const report = generateSnapshot([], [], source);
  const token = await sealSnapshot(report, secret);
  assert.deepEqual(await openSnapshot(token, 55523, secret), report);
  await assert.rejects(openSnapshot(token, 53765, secret));
  const parts = token.split('.');
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  payload.snapshot.attacks.members[0].effectiveShares = 999;
  parts[1] = Buffer.from(JSON.stringify(payload)).toString('base64url');
  await assert.rejects(openSnapshot(parts.join('.'), 55523, secret));
  await assert.rejects(openSnapshot(await sealSnapshot(report, secret, -1), 55523, secret));
});
test('legacy reports remain readable explicitly untrusted and malformed nested fields fail safely', () => {
  const report: any = generateSnapshot([], [], source);
  delete report.provenance; delete report.accolades;
  const legacy = readSnapshot(report, 55523);
  assert.equal(legacy.provenance.trust, 'legacy-unverified');
  assert.throws(() => readSnapshot({ ...report, attacks: { ...report.attacks, members: [{ attackerId: 7 }] } }, 55523));
  assert.throws(() => readSnapshot(report, 53765));
});
test('explicit outcome changes preserve metrics and use frozen accolade variants', () => {
  const report = generateSnapshot([], [], source);
  const changed = overrideOutcome(report, 'defeat');
  assert.equal(changed.warResult, 'defeat');
  assert.equal(changed.provenance.outcomeSource, 'leadership-override');
  assert.deepEqual(changed.attacks, report.attacks);
  assert.deepEqual(changed.accolades, report.accolades);
});
