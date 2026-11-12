import test from 'node:test';
import assert from 'node:assert/strict';
import { runImportJob } from '../../src/lib/import-job-worker';
import { initialStages } from '../../src/lib/import-job-types';

test('worker excludes attacks started before the war even when Torn returns them by end time',async()=>{
 const commits:{stage:string;rows:any[];next:number|null}[]=[];let failure='';let pages=0;
 const job={id:'job',sessionId:'session',userId:7,factionId:55523,from:100,to:200,leaseToken:'lease',stages:initialStages(100,Date.now())};
 const store={heartbeat:async()=>true,beginStage:async()=>{},getSessionFence:async()=>({}),
  commitPage:async(_id:unknown,_lease:unknown,stage:string,rows:any[],next:number|null)=>{commits.push({stage,rows,next});},
  fail:async(_id:unknown,_lease:unknown,_stage:unknown,message:string)=>{failure=message;}};
 await runImportJob(store as any,job as any,{getCredential:async()=> 'synthetic-range-key',delay:async()=>{},fetchApi:async url=>{
  const path=new URL(url).pathname;
  if(path==='/v2/user')return Response.json({profile:{id:7},faction:{id:55523,position:'Commander'}});
  if(path==='/v2/faction/revives')return Response.json({revives:[],_metadata:{links:{next:null}}});
  pages++;
  if(pages===1)return Response.json({attacks:Array.from({length:100},(_,i)=>({id:i+1,started:99+i,ended:101+i})),_metadata:{links:{next:'?from=199'}}});
  return Response.json({attacks:[{id:101,started:200,ended:200}],_metadata:{links:{next:null}}});
 }});
 assert.equal(failure,'');
 assert.equal(pages,2);
 assert.equal(commits.length,3);
 assert.equal(commits[0].rows.length,99);
 assert.equal(commits[0].rows[0].id,2);
 assert.equal(commits[0].rows.at(-1).id,100);
 assert.equal(commits[0].next,199);
 assert.deepEqual(commits[1].rows.map(r=>r.id),[101]);
 assert.equal(commits[1].next,null);
 assert.equal(commits[2].stage,'revives');
});

test('worker rejects malformed timestamps instead of silently dropping them',async()=>{
 let commits=0,failure='';
 const job={id:'job',sessionId:'session',userId:7,factionId:55523,from:100,to:200,leaseToken:'lease',stages:initialStages(100,Date.now())};
 const store={heartbeat:async()=>true,beginStage:async()=>{},getSessionFence:async()=>({}),commitPage:async()=>{commits++;},fail:async(_id:unknown,_lease:unknown,_stage:unknown,message:string)=>{failure=message;}};
 await runImportJob(store as any,job as any,{getCredential:async()=> 'synthetic-range-key',delay:async()=>{},fetchApi:async url=>
  new URL(url).pathname==='/v2/user'?Response.json({profile:{id:7},faction:{id:55523,position:'Commander'}})
  :Response.json({attacks:[{id:1,started:'not-a-timestamp'}],_metadata:{links:{next:null}}})});
 assert.equal(commits,0);
 assert.match(failure,/timestamp/i);
});

async function runPages(attackPages:{items:any[];next:string|null}[],revives:any[]=[]) {
 const commits:{stage:string;ids:number[];next:number|null}[]=[];let failure='';let fetched=0;
 const job={id:'job',sessionId:'session',userId:7,factionId:55523,from:100,to:200,leaseToken:'lease',stages:initialStages(100,Date.now())};
 const store={heartbeat:async()=>true,beginStage:async()=>{},getSessionFence:async()=>({}),
  commitPage:async(_id:unknown,_lease:unknown,stage:string,rows:any[],next:number|null)=>{commits.push({stage,ids:rows.map(r=>r.id),next});},
  fail:async(_id:unknown,_lease:unknown,_stage:unknown,message:string)=>{failure=message;}};
 await runImportJob(store as any,job as any,{getCredential:async()=> 'synthetic-range-key',delay:async()=>{},fetchApi:async url=>{
  const path=new URL(url).pathname;
  if(path==='/v2/user')return Response.json({profile:{id:7},faction:{id:55523,position:'Commander'}});
  if(path==='/v2/faction/revives')return Response.json({revives,_metadata:{links:{next:null}}});
  const page=attackPages[fetched++];assert.ok(page,'worker must not fetch unexpected pages');
  return Response.json({attacks:page.items,_metadata:{links:{next:page.next}}});
 }});
 return {commits,failure,fetched};
}

test('a full filtered page cannot bypass the non-advancing cursor guard',async()=>{
 const result=await runPages([{items:Array.from({length:100},(_,i)=>({id:i+1,started:99,ended:100})),next:'?from=100'}]);
 assert.match(result.failure,/pagination did not advance/);
 assert.deepEqual(result.commits,[]);
 assert.equal(result.fetched,1);
});

for(const [name,next,wantCursor] of [['short same-cursor','?from=100',101],['advancing','?from=150',150]] as const) {
 test(`an empty filtered ${name} page still reaches the next valid attack`,async()=>{
  const result=await runPages([
   {items:[{id:1,started:99,ended:100}],next},
   {items:[{id:2,started:150,ended:151}],next:null},
  ]);
  assert.equal(result.failure,'');
  assert.deepEqual(result.commits,[{stage:'attacks',ids:[],next:wantCursor},{stage:'attacks',ids:[2],next:null},{stage:'revives',ids:[],next:null}]);
  assert.equal(result.fetched,2);
 });
}

test('attack and revive ranges include both exact boundaries and exclude events on either side',async()=>{
 const result=await runPages([{items:[99,100,200,201].map((started,i)=>({id:i+1,started,ended:started+1})),next:null}],
  [99,100,200,201].map((timestamp,i)=>({id:i+11,timestamp})));
 assert.equal(result.failure,'');
 assert.deepEqual(result.commits,[{stage:'attacks',ids:[2,3],next:null},{stage:'revives',ids:[12,13],next:null}]);
});
