import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const policy = async () => import('../../scripts/release-policy.mjs');
const now = new Date('2026-10-21T00:00:00Z');
const finding = { VulnerabilityID: 'CVE-2026-1234', PkgName: 'openssl', Severity: 'HIGH' };
const report = { SchemaVersion: 2, Results: [{ Target: 'alpine', Vulnerabilities: [finding] }] };
const exception = { image: 'runtime', vulnerability: finding.VulnerabilityID, package: finding.PkgName, owner: 'security', reason: 'Upstream fix tracked in issue #60', created: '2026-10-20', expires: '2026-11-01' };
test('HIGH and CRITICAL block release; lower severities remain reviewable', async () => {
 const { evaluateScan } = await policy();
 assert.equal(evaluateScan(report, [], 'runtime', now).passed, false);
 assert.equal(evaluateScan({ ...report, Results: [{ Vulnerabilities: [{ ...finding, Severity: 'CRITICAL' }] }] }, [], 'runtime', now).passed, false);
 assert.equal(evaluateScan({ ...report, Results: [{ Vulnerabilities: [{ ...finding, Severity: 'MEDIUM' }] }] }, [], 'runtime', now).passed, true);
});
test('exceptions match image, CVE and package exactly and expire within 30 days', async () => {
 const { evaluateScan } = await policy();
 assert.equal(evaluateScan(report, [exception], 'runtime', now).passed, true);
 assert.equal(evaluateScan(report, [exception], 'migration', now).passed, false);
 for (const change of [{ expires: '2026-10-21' }, { expires: '2027-01-01' }, { owner: '' }, { reason: '' }, { created: '2026-10-22' }, { expires: 'invalid' }, { package: '*' }]) {
  assert.throws(() => evaluateScan(report, [{ ...exception, ...change }], 'runtime', now), /exception/i);
 }
});
test('missing or malformed scan results fail closed; stale exceptions need removal', async () => {
 const { evaluateScan } = await policy();
 for (const invalid of [{}, { SchemaVersion: 2 }, { SchemaVersion: 2, Results: 'invalid' }, { SchemaVersion: 2, Results: [{ Vulnerabilities: [{}] }] }]) assert.throws(() => evaluateScan(invalid, [], 'runtime', now), /scan/i);
 assert.throws(() => evaluateScan({ SchemaVersion: 2, Results: [] }, [exception], 'runtime', now), /unused/i);
});
test('all workflow action and external container inputs are immutable', () => {
 for (const file of readdirSync('.github/workflows').filter(f=>f.endsWith('.yml')).map(f=>`.github/workflows/${f}`)) {
  const source = readFileSync(file, 'utf8');
  for (const match of source.matchAll(/uses:\s*([^\s#]+)/g)) assert.match(match[1], /^[\w-]+\/[\w-]+@[a-f0-9]{40}$/, match[1]);
 }
 for(const input of Object.values(JSON.parse(readFileSync('.github/build-inputs.json','utf8'))))assert.match(input,/@sha256:[a-f0-9]{64}$/);
 for (const file of ['Dockerfile', 'compose.yml', 'compose.prod.yml']) {
  const source = readFileSync(file, 'utf8');
  for (const match of source.matchAll(/(?:FROM|image:)\s*([^\s]+)/g)) {
   if (match[1].includes('/') || match[1].startsWith('node:') || match[1].startsWith('postgres:')) assert.match(match[1], /@sha256:[a-f0-9]{64}$/);
  }
 }
});
