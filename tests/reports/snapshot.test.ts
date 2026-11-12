import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSnapshot, sealSnapshot, openSnapshot, readSnapshot, overrideOutcome } from '../../src/lib/report-snapshot';
import { WAR_CONFIG } from '../../src/lib/warConfig';
import { flattenAttackToDrizzle } from '../../src/lib/import-mappers';
const source = { factionId: 55523, from: 100, to: 200, roster: [{ id: 7, name: 'Frozen Name', role: 'Recruit' }], rosterAt: 150, generatedAt: 200, warId: null, outcome: 'unknown' as const, outcomeSource: 'unspecified' as const, coverage: { status: 'unknown' as const, attacks: 0, revives: 0 } };
const secret = new Uint8Array(32).fill(7);
test('loss points use the scoring weight once and remain frozen after weights change',()=>{
 const original=WAR_CONFIG.weights.inside;
 let saved:any;
 try{
  Object.assign(WAR_CONFIG.weights,{inside:1.5});
  const rows=['Lost','Assist'].map((result,index)=>flattenAttackToDrizzle({id:index+1,started:150+index,
   attacker:{id:7,faction:{id:55523}},defender:{id:8,faction:{id:42}},result,is_ranked_war:true,chain:0,modifiers:{war:1}}));
  saved=JSON.parse(JSON.stringify(generateSnapshot(rows,[],source)));
  assert.equal(saved.attacks.members[0].validScore,3);
  assert.equal(saved.attacks.members[0].lostWarAttacks,1);
  assert.equal(saved.attacks.members[0].lostWarScore,1.5);
 }finally{Object.assign(WAR_CONFIG.weights,{inside:original});}
 assert.equal(readSnapshot(saved,55523,true).attacks.members[0].lostWarScore,1.5);
});
test('saved reports reject incomplete or invalid loss breakdowns',()=>{
 const base=generateSnapshot([],[],source);
 for(const fields of [
  {lostWarAttacks:0},{lostWarScore:0},
  {lostWarAttacks:-1,lostWarScore:0},{lostWarAttacks:0.5,lostWarScore:0},
  {lostWarAttacks:1,lostWarScore:0},{lostWarAttacks:0,lostWarScore:-1},
  {lostWarAttacks:0,lostWarScore:1},{lostWarAttacks:0,lostWarScore:Infinity},
  {lostWarAttacks:0,lostWarScore:NaN},
 ]) {
  const invalid=structuredClone(base);
  delete invalid.attacks.members[0].lostWarAttacks;
  delete invalid.attacks.members[0].lostWarScore;
  Object.assign(invalid.attacks.members[0],fields);
  assert.throws(()=>readSnapshot(invalid,55523,true),{status:422});
 }
});
test('new signed reports credit war assists and losses while saved v2 scores and payouts stay frozen',async()=>{
 const rows=['Assist','Lost'].map((result,index)=>flattenAttackToDrizzle({
  id:index+1,started:150+index,
  attacker:{id:7,name:'Helper',faction:{id:55523}},
  defender:{id:8,name:'Enemy',faction:{id:42,name:'Opponent'}},
  result,is_ranked_war:true,chain:0,respect_gain:0,modifiers:{war:1},
 }));
 const old:any=generateSnapshot([],[],source);
 old.provenance.scoring.version='war-metrics-v2';
 delete old.attacks.members[0].lostWarAttacks;
 delete old.attacks.members[0].lostWarScore;
 old.payout={acceptedAt:'then',distribution:[{amount:99,paid:true}]};
 const before=structuredClone(old);
 const report=generateSnapshot(rows,[],source);
 assert.equal(report.attacks.members[0].validScore,2);
 assert.equal(report.attacks.totalValid,2);
 assert.equal(report.attacks.members[0].lostWarAttacks,1);
 assert.equal(report.attacks.members[0].lostWarScore,1);
 assert.notEqual(report.provenance.scoring.version,'war-metrics-v2');
 assert.deepEqual(await openSnapshot(await sealSnapshot(report,secret),55523,secret),report);
 assert.deepEqual(readSnapshot(old,55523,true),before);
 assert.deepEqual(old,before);
});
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
test('populated metrics and accolades survive signed JSON and PostgreSQL key ordering',async()=>{
 const attack:any={id:1,started:150,attacker_id:7,attacker_name:'Old',attacker_faction_id:55523,defender_id:8,defender_name:'Enemy',defender_faction_id:42,defender_faction_name:'Enemy',mod_war:2,chain:1,result:'Hospitalized',respect_gain:1,mod_fair_fight:2,mod_retaliation:1,mod_group:1,mod_overseas:1,mod_chain:1};
 const report=generateSnapshot([attack],[],source);
 assert.equal(report.attacks.members[0].validScore,1);
 assert.ok(report.accolades.victory.length>0);
 const saved=JSON.parse(JSON.stringify(report));
 assert.deepEqual(await openSnapshot(await sealSnapshot(report,secret),55523,secret),saved);
 assert.deepEqual(readSnapshot(saved,55523).accolades,report.accolades);
});
test('legacy accolades have stable presentation across repeated reads',()=>{
 const attack:any={id:1,started:150,attacker_id:7,attacker_name:'Old',attacker_faction_id:55523,defender_id:8,defender_name:'Enemy',defender_faction_id:42,defender_faction_name:'Enemy',mod_war:2,chain:1,result:'Hospitalized',respect_gain:1,mod_fair_fight:2};
 const report:any=generateSnapshot([attack],[],source);delete report.provenance;delete report.accolades;
 const first=readSnapshot(report,55523);for(let i=0;i<10;i++)assert.deepEqual(readSnapshot(report,55523).accolades,first.accolades);
});
test('unsupported snapshot versions and malformed metadata are rejected at saved read boundary',()=>{
 const report:any=generateSnapshot([],[],source);
 assert.throws(()=>readSnapshot({...report,provenance:{...report.provenance,version:2}},55523),{status:422});
 assert.throws(()=>readSnapshot({...report,meta:{...report.meta,factionMeanValidScore:'not-a-number'}},55523),{status:422});
});
test('live server refuses to mint a token larger than the save boundary',async()=>{
 const oversized:any={...generateSnapshot([],[],source),extra:'x'.repeat(1200000)};
 await assert.rejects(sealSnapshot(oversized,secret),{status:413});
});
test('family identity is frozen, signed, validated and compatible with unnamed snapshots',async()=>{
 const report=generateSnapshot([],[],{...source,factionName:'Family at the war'});
 const frozen=JSON.parse(JSON.stringify(report));
 assert.equal(report.meta.ourFactionName,'Family at the war');
 assert.deepEqual(await openSnapshot(await sealSnapshot(report,secret),55523,secret),frozen);
 for(const name of ['',null,42,{},'x'.repeat(201)]) {
  assert.throws(()=>readSnapshot({...report,meta:{...report.meta,ourFactionName:name}},55523),{status:422});
 }
 assert.throws(()=>readSnapshot({...report,meta:{...report.meta,ourFactionName:'Different family'}},55523),{status:422});
 assert.throws(()=>readSnapshot({...report,provenance:{...report.provenance,factionId:53765}},55523),{status:422});
 const old:any=structuredClone(report);delete old.meta.ourFactionName;delete old.provenance.factionName;
 assert.deepEqual(readSnapshot(old,55523,true),old);
 old.payout={acceptedAt:'then',distribution:[{amount:99,paid:true}]};
 const legacy=structuredClone(old);delete legacy.provenance;delete legacy.accolades;
 const before=structuredClone(legacy);
 const loaded:any=readSnapshot(legacy,55523,false);
 assert.equal(loaded.meta.ourFactionId,55523);assert.equal(loaded.meta.ourFactionName,undefined);
 assert.deepEqual(loaded.attacks,old.attacks);assert.deepEqual(loaded.payout,old.payout);
 assert.deepEqual(legacy,before);
});
