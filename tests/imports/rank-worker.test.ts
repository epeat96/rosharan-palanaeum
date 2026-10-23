import test from 'node:test';
import assert from 'node:assert/strict';
import { runImportJob } from '../../src/lib/import-job-worker';
import { initialStages } from '../../src/lib/import-job-types';
for (const demotion of ['before-page','before-commit']) test(`actual worker rejects fresh role downgrade ${demotion} without committing events`,async()=>{
 let proofs=0,commits=0,pages=0;let failure='';
 const job={id:'job',sessionId:'session',userId:7,factionId:55523,from:1,to:100,leaseToken:'lease',stages:initialStages(1,Date.now())};
 const store={heartbeat:async()=>true,beginStage:async()=>{},getSessionFence:async()=>({}),commitPage:async()=>{commits++;},fail:async(_id:any,_token:any,_stage:any,message:string)=>{failure=message;}};
 await runImportJob(store as any,job as any,{getCredential:async()=> 'synthetic-key',delay:async()=>{},fetchApi:async url=>{
  if(new URL(url).pathname==='/v2/user')return Response.json({profile:{id:7},faction:{id:55523,position:++proofs===1 && demotion==='before-commit'?'Commander':'Bondsmith'}});
  pages++;return Response.json({attacks:[],_metadata:{links:{next:null}}});
 }});
 assert.equal(commits,0);assert.equal(pages,demotion==='before-page'?0:1);assert.match(failure,/Commander/);
});
