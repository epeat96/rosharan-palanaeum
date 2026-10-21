import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWarMetrics, classifyOutgoingAttacks, computeEffectiveShares, computeShareTier, type RawAttack } from '../../src/lib/warMetrics';
import { assignAccolades } from '../../src/lib/accolades';
const attack=(id:number,chain:number,mod_war=1,result='Hospitalized',attacker_id=1):RawAttack=>({id,chain,mod_war,result,started:id,attacker_id,attacker_name:`Member ${attacker_id}`,attacker_faction_id:42,defender_id:99,defender_name:'Opponent',defender_faction_id:43,defender_faction_name:'Opponent',respect_gain:1,mod_fair_fight:2,mod_group:1,mod_retaliation:1,mod_overseas:1,mod_chain:1});
test('chain bonus validates only its own chain group and valid outside results',()=>{
 const rows=[attack(1,1),attack(2,9),attack(3,10,2),attack(4,11,1,'Lost'),attack(5,1),attack(6,9),attack(7,10,2,'Lost')];
 assert.deepEqual(classifyOutgoingAttacks(rows.reverse(),42).map(a=>[a.id,a.category]),[[1,'valid_outside'],[2,'valid_outside'],[3,'inside'],[4,'invalid_outside'],[5,'invalid_outside'],[6,'invalid_outside'],[7,'inside']]);
 assert.equal(classifyOutgoingAttacks([attack(1,10,2),attack(2,11)],42)[1].category,'invalid_outside','unobserved chain start cannot earn bonus');
});
test('rank floors preserve earned tiers and unknown rank has no floor',()=>{
 for(const [rank,floor] of [['Recruit',1],['Squire',.75],['Knight',.5],['Commander',.25],['Leader',0],['unknown',0]] as const){
  assert.equal(computeEffectiveShares(0,rank),floor);
  assert.equal(computeEffectiveShares(2,rank),2);
 }
 for(const [boundary,above,below] of [[.75,'2.0x','1.5x'],[.5,'1.5x','1.25x'],[.25,'1.25x','1.0x'],[-.25,'1.0x','0.75x'],[-.5,'0.75x','0.5x']] as const){
  assert.equal(computeShareTier(boundary),above);assert.equal(computeShareTier(boundary-1e-8),below);
 }
});
test('empty metrics are finite zeroes and award no accolades',()=>{
 const report=buildWarMetrics([],[],42,new Map());
 assert.equal(report.meta.factionMeanValidScore,0);assert.equal(report.attacks.total,0);assert.equal(report.revives.total,0);
 assert.deepEqual(report.attacks.members,[]);assert.deepEqual(assignAccolades(report,true),[]);assert.deepEqual(assignAccolades(report,false),[]);
 assert.ok(!JSON.stringify(report).includes('null'),'no NaN/Infinity serialized as null');
});
test('accolades respect outcome, thresholds, unique award identity and three-award cap',()=>{
 const rows=[attack(1,1,2,'Mugged'),attack(2,2,2,'Mugged'),attack(3,3,2,'Hospitalized',2)];
 rows[0].mod_chain=2;rows[0].mod_retaliation=2;rows[0].mod_overseas=2;rows[0].mod_group=2;
 const report=buildWarMetrics(rows,[],42,new Map([[1,'Recruit'],[2,'Knight']]));
 for(const victory of [true,false]){
  const awards=assignAccolades(report,victory);const all=awards.flatMap(m=>m.assigned);
  assert.ok(all.length>0);assert.equal(new Set(all.map(a=>a.id)).size,all.length);
  assert.ok(awards.every(m=>m.assigned.length<=3));assert.ok(all.every(a=>a.category===(victory?'Victory':'Defeat')));
  assert.ok(all.every(a=>a.title && a.description && a.icon));
 }
});
