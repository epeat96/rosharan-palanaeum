import assert from 'node:assert/strict';
import { runImportJob } from '../../src/lib/import-job-worker';
import { initialStages } from '../../src/lib/import-job-types';
import { UpstreamBudget } from '../../src/lib/upstream-budget';
export interface BudgetRequest { at:number; kind:string }
// Zero upstream/DB latency exposes first-page and stage-transition bursts.
export async function workerTraffic() {
 let now=0,commits=0,proofs=0,credentialReads=0;
 const requests:{at:number;kind:string}[]=[];
 const stagePages={attacks:0,revives:0};
 const job={id:'job',sessionId:'session',userId:7,factionId:55523,from:1,to:1000,leaseToken:'lease',stages:initialStages(1,0)};
 const store={heartbeat:async()=>true,beginStage:async()=>{},getSessionFence:async()=>({}),commitPage:async()=>{commits++;},fail:async(_id:unknown,_token:unknown,_stage:unknown,message:string)=>{assert.fail(message);}};
 await runImportJob(store as any,job as any,{
  getCredential:async()=>{credentialReads++;return 'synthetic-budget-key';},
  delay:async ms=>{now+=ms;},
  fetchApi:async url=>{
   const path=new URL(url).pathname;
   requests.push({at:now,kind:path});
   if(path==='/v2/user'){proofs++;return Response.json({profile:{id:7},faction:{id:55523,position:'Commander'}});}
   const stage=path.includes('attacks')?'attacks':'revives';
   const page=++stagePages[stage];
   return Response.json({[stage]:[],_metadata:{links:{next:page<55?`https://api.torn.com/v2/faction/${stage}?from=${page+1}`:null}}});
  },
 });
 return {requests,now,commits,proofs,credentialReads};
}

export function normalTraffic(now:number) {
 const requests:BudgetRequest[]=[];
 // More frequent than normal shell refresh; cluster a full control workflow
 // at each minute boundary, including the extra start/retry identity proofs.
 for(let at=0;at<=now;at+=15_000)requests.push({at,kind:'shell permission refresh'});
 for(let at=0;at<=now;at+=60_000){
  const controls=['initial history','start authority','start identity','reconnect','cancel authority','retry authority','retry identity','reconnect'];
  controls.forEach((kind,n)=>requests.push({at:at+n,kind}));
  // Two simultaneous web/worker refreshes, conservatively every minute rather
  // than the actual five-minute credential refresh policy.
  requests.push({at,kind:'worker credential refresh'},{at,kind:'worker credential refresh'});
 }
 return requests;
}

export function assertBudget(requests:BudgetRequest[]) {
 requests=[...requests].sort((a,b)=>a.at-b.at);
 let clock=0,max=0;
 const budget=new UpstreamBudget({now:()=>clock});budget.registerKeyOwner('synthetic-budget-key',7);
 for(const request of requests){
  clock=request.at;
  const count=requests.filter(other=>other.at>clock-60_000&&other.at<=clock).length;
  max=Math.max(max,count);
  assert.doesNotThrow(()=>budget.reserve('synthetic-budget-key'),`${request.kind} at ${clock}; ${count} requests in sliding minute`);
 }
 return max;
}
