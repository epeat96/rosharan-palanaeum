import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLiveSnapshot } from '../../src/lib/report-live';
const auth={id:99,name:'Leader',factionId:55523,position:'Leader'};
const response=(value:any)=>new Response(JSON.stringify(value));
function deps(){return {readEvents:async()=>({attacks:[],revives:[]}),verifyCredential:async()=>({userId:auth.id,factionId:auth.factionId,factionName:'Current Family'}),fetchApi:async(url:string)=>response(url.includes('/members')?{members:[{id:7,name:'Name',position:'Recruit'}]}:{rankedwarreport:{start:100,end:200,winner:55523,factions:[{id:42,name:'Opponent'},{id:55523,name:'Historical Family'}]}}),now:()=>200};}
test('authoritative roster/war outcome and exact interval produce matching snapshot',async()=>{
 const result=await buildLiveSnapshot(auth,'dummy',{from:100,to:200,warId:9},deps());
 assert.equal(result.warResult,'victory');assert.equal(result.provenance.outcomeSource,'torn-rankedwarreport');assert.equal(result.attacks.members[0].rank,'Recruit');
 assert.equal(result.meta.ourFactionId,auth.factionId);
 assert.equal(result.meta.ourFactionName,'Historical Family');
 assert.equal(result.provenance.factionName,'Historical Family');
 await assert.rejects(buildLiveSnapshot(auth,'dummy',{from:101,to:200,warId:9},deps()),{status:400});
 const foreign=deps();foreign.fetchApi=async(url)=>response(url.includes('/members')?{members:[]}:{rankedwarreport:{start:100,end:200,winner:42,factions:[{id:42},{id:43}]}});
 await assert.rejects(buildLiveSnapshot(auth,'dummy',{from:100,to:200,warId:9},foreign),{status:403});
});
test('manual ranges freeze freshly verified identity, never a session name or attack participant name',async()=>{
 const d=deps();
 const staleAuth={...auth,factionName:'Stale session name'};
 const result=await buildLiveSnapshot(staleAuth,'dummy',{from:100,to:200},d);
 assert.equal(result.meta.ourFactionName,'Current Family');
 assert.equal(result.provenance.factionName,'Current Family');
 const foreign=deps();foreign.verifyCredential=async()=>({userId:auth.id,factionId:53765,factionName:'Other Family'});
 let read=false;foreign.readEvents=async()=>{read=true;return {attacks:[],revives:[]};};
 await assert.rejects(buildLiveSnapshot(auth,'dummy',{from:100,to:200},foreign),{status:403});
 assert.equal(read,false);
});
test('missing or invalid historical war names use ID only, including keyed faction responses',async()=>{
 for(const name of [undefined,null,'',' '.repeat(3),42,'x'.repeat(201)]) {
  const d=deps();
  d.fetchApi=async(url)=>response(url.includes('/members')?{members:[]}:{rankedwarreport:{start:100,end:200,winner:55523,factions:{55523:{name},42:{name:'Opponent'}}}});
  const result=await buildLiveSnapshot(auth,'dummy',{from:100,to:200,warId:9},d);
  assert.equal(result.meta.ourFactionId,55523);assert.equal(result.meta.ourFactionName,undefined);
 }
});
test('malformed roster cannot become trusted eligibility; credential is required before DB reads',async()=>{
 const d=deps();d.fetchApi=async()=>response({members:[{id:7,name:null,position:'Leader'}]});
 await assert.rejects(buildLiveSnapshot(auth,'dummy',{from:100,to:200},d),{status:502});
 await assert.rejects(buildLiveSnapshot(auth,null,{from:100,to:200},deps()),{status:400});
});
