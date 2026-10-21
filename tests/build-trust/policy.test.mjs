import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const policy = async () => import('../../scripts/release-policy.mjs');
const now = new Date('2026-10-21T00:00:00Z');
const finding = { VulnerabilityID: 'CVE-2026-1234', PkgName: 'openssl', Severity: 'HIGH' };
// Container metadata and both package inventories mirror the retained Trivy JSON.
const scan = vulnerabilities => ({
 SchemaVersion: 2, ArtifactName: '/image', ArtifactType: 'container_image',
 Metadata: { ImageID: 'sha256:'+'a'.repeat(64), OS: { Family: 'alpine', Name: '3.24.2' } },
 Results: [
  { Target: '/image (alpine 3.24.2)', Class: 'os-pkgs', Type: 'alpine', Packages: [{ Name: 'openssl', Version: '3.5.4-r0' }], Vulnerabilities: vulnerabilities },
  { Target: 'Node.js', Class: 'lang-pkgs', Type: 'node-pkg', Packages: [{ Name: 'astro', Version: '6.0.0' }] },
 ],
});
const report = scan([finding]);
const exception = { image: 'runtime', vulnerability: finding.VulnerabilityID, package: finding.PkgName, owner: 'security', reason: 'Upstream fix tracked in issue #60', created: '2026-10-20', expires: '2026-11-01' };
test('HIGH and CRITICAL block release; lower severities remain reviewable', async () => {
 const { evaluateScan } = await policy();
 assert.equal(evaluateScan(report, [], 'runtime', now).passed, false);
 assert.equal(evaluateScan(scan([{ ...finding, Severity: 'CRITICAL' }]), [], 'runtime', now).passed, false);
 assert.equal(evaluateScan(scan([{ ...finding, Severity: 'MEDIUM' }]), [], 'runtime', now).passed, true);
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
 assert.throws(() => evaluateScan(scan([]), [exception], 'runtime', now), /unused/i);
});

test('empty and content-free reports cannot authorize runtime or migration images', async () => {
 const { evaluateScan } = await policy();
 for (const image of ['runtime','migration']) for (const Results of [[], [{}]]) {
  assert.throws(() => evaluateScan({ SchemaVersion: 2, Results }, [], image, now), /scan|coverage/i);
  assert.throws(() => evaluateScan({ ...scan([]), Results }, [], image, now), /scan|coverage/i);
 }
});

test('container identity and both OS and Node package coverage are required', async () => {
 const { evaluateScan } = await policy();
 const valid=scan([]);
 const invalid=[
  { ...valid, ArtifactType:'filesystem' }, { ...valid, ArtifactName:'' }, { ...valid, Metadata:undefined },
  { ...valid, Metadata:{ ...valid.Metadata, ImageID:'unbound' } },
  { ...valid, Metadata:{ ...valid.Metadata, OS:{} } },
  { ...valid, Results:[valid.Results[0]] }, { ...valid, Results:[valid.Results[1]] },
 ];
 for(const field of ['Target','Class','Type','Packages']) {
  const incomplete=structuredClone(valid);delete incomplete.Results[0][field];invalid.push(incomplete);
 }
 for(const Packages of [[],{},[null],[{}],[{Name:'openssl'}],[{Name:'',Version:'1'}]]) {
  const incomplete=structuredClone(valid);incomplete.Results[0].Packages=Packages;invalid.push(incomplete);
 }
 for(const entry of [null,[],42,'invalid'])invalid.push({...valid,Results:[...valid.Results,entry]});
 for(const candidate of invalid)assert.throws(()=>evaluateScan(candidate,[],'runtime',now),/scan|coverage/i);
});

test('complete zero-findings reports pass with omitted or empty vulnerability arrays', async () => {
 const { evaluateScan } = await policy();
 for(const image of ['runtime','migration']) {
  const complete=scan([]);complete.Results[1].Vulnerabilities=[];
  for(const omit of [false,true]) {
   if(omit)for(const result of complete.Results)delete result.Vulnerabilities;
   const result=evaluateScan(complete,[],image,now);
   assert.equal(result.passed,true);assert.deepEqual(result.blocked,[]);
   assert.equal(result.coverage.os.family,'alpine');
   assert.deepEqual(result.coverage.results.map(r=>[r.class,r.type,r.packages]),[['os-pkgs','alpine',1],['lang-pkgs','node-pkg',1]]);
  }
 }
});

test('malformed findings cannot masquerade as zero vulnerabilities', async () => {
 const { evaluateScan } = await policy();
 for(const findings of [null,{},[null],[{}],[{...finding,Severity:'high'}]]) {
  assert.throws(()=>evaluateScan(scan(findings),[],'runtime',now),/scan/i);
 }
});

test('retained complete runtime and migration Trivy reports remain accepted', async () => {
 const { evaluateScan } = await policy();
 for(const image of ['runtime','migration']) {
  const report=JSON.parse(execFileSync('unzip',['-p','docs/superpowers/progress/build-trust-evidence/preliminary-release-json.zip',`${image}/vulnerabilities.json`],{encoding:'utf8',maxBuffer:1024*1024}));
  const result=evaluateScan(report,[],image,now);
  assert.equal(result.passed,true);assert.deepEqual(result.blocked,[]);
 }
});

test('policy CLI blocks incomplete scans and retains meaningful failure evidence', () => {
 const dir=mkdtempSync(join(tmpdir(),'build-trust-policy-'));
 try {
  const input=join(dir,'scan.json'),exceptions=join(dir,'exceptions.json'),output=join(dir,'policy.json');
  writeFileSync(exceptions,'[]');
  for(const candidate of [{SchemaVersion:2,Results:[]},{SchemaVersion:2,Results:[{}]},scan([])]) {
   writeFileSync(input,JSON.stringify(candidate));
   const result=spawnSync(process.execPath,['scripts/release-policy.mjs',input,exceptions,'runtime',output],{encoding:'utf8'});
   const complete=candidate.ArtifactType==='container_image';
   assert.equal(result.status,complete?0:1);
   const evidence=JSON.parse(readFileSync(output,'utf8'));
   assert.equal(evidence.passed,complete);
   if(!complete)assert.match(evidence.errors.join(' '),/scan|coverage/i);
  }
 } finally {rmSync(dir,{recursive:true,force:true});}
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
