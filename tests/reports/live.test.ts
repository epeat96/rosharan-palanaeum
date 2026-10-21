import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLiveSnapshot } from '../../src/lib/report-live';
const auth={id:99,name:'Leader',factionId:55523,position:'Leader'};
const response=(value:any)=>new Response(JSON.stringify(value));
function deps(){return {readEvents:async()=>({attacks:[],revives:[]}),verifyCredential:async()=>{},fetchApi:async(url:string)=>response(url.includes('/members')?{members:[{id:7,name:'Name',position:'Recruit'}]}:{rankedwarreport:{start:100,end:200,winner:55523,factions:[{id:55523},{id:42}]}}),now:()=>200};}
test('authoritative roster/war outcome and exact interval produce matching snapshot',async()=>{
 const result=await buildLiveSnapshot(auth,'dummy',{from:100,to:200,warId:9},deps());
 assert.equal(result.warResult,'victory');assert.equal(result.provenance.outcomeSource,'torn-rankedwarreport');assert.equal(result.attacks.members[0].rank,'Recruit');
 await assert.rejects(buildLiveSnapshot(auth,'dummy',{from:101,to:200,warId:9},deps()),{status:400});
 const foreign=deps();foreign.fetchApi=async(url)=>response(url.includes('/members')?{members:[]}:{rankedwarreport:{start:100,end:200,winner:42,factions:[{id:42},{id:43}]}});
 await assert.rejects(buildLiveSnapshot(auth,'dummy',{from:100,to:200,warId:9},foreign),{status:403});
});
test('malformed roster cannot become trusted eligibility; credential is required before DB reads',async()=>{
 const d=deps();d.fetchApi=async()=>response({members:[{id:7,name:null,position:'Leader'}]});
 await assert.rejects(buildLiveSnapshot(auth,'dummy',{from:100,to:200},d),{status:502});
 await assert.rejects(buildLiveSnapshot(auth,null,{from:100,to:200},deps()),{status:400});
});
