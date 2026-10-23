import { generateSnapshot, ReportError, type WarOutcome } from './report-snapshot';
import type { RawAttack, RawRevive } from './warMetrics';
import type { UserAuth } from './permissions';
import { RequestLimitError } from './request-limits';
import { retryAfterSeconds } from './import-credential';
import { isFactionName } from './report-faction';
export interface LiveRange {from:number;to:number;warId?:number;warResult?:WarOutcome}
export interface LiveDependencies {
 readEvents:(factionId:number,from:number,to:number)=>Promise<{attacks:RawAttack[];revives:RawRevive[]}>;
 verifyCredential:(key:string,auth:UserAuth)=>Promise<{userId:number;factionId:number;factionName?:string}>;
 fetchApi:(url:string,key:string)=>Promise<Response>;
 now:()=>number;
}
export async function buildLiveSnapshot(auth:UserAuth,key:string|null,range:LiveRange,deps:LiveDependencies) {
 if(!key) throw new ReportError(400,'Reconnect your Torn credential to generate a trusted roster snapshot.');
 const identity=await deps.verifyCredential(key,auth);
 if(identity.userId!==auth.id||identity.factionId!==auth.factionId) throw new ReportError(403,'Credential identity does not match the authenticated session.');
 let factionName=isFactionName(identity.factionName)?identity.factionName:undefined;
 const fetchJson=async(path:string)=>{
   const res=await deps.fetchApi(`https://api.torn.com/v2/faction/${path}?key=${encodeURIComponent(key)}`,key);
   if(res.status===429) throw new RequestLimitError(retryAfterSeconds(res));
   if(!res.ok) throw new ReportError(502,'Could not load report source from Torn.');
   const data=await res.json();if(data?.error?.code===5) throw new RequestLimitError(retryAfterSeconds(res));
   if(data?.error) throw new ReportError(502,'Could not load report source from Torn.');return data;
 };
 const rosterData=await fetchJson(`${auth.factionId}/members`);
 const raw=rosterData?.members;
 if(!raw||typeof raw!=='object') throw new ReportError(502,'Invalid roster source.');
 const roster=Array.isArray(raw)?raw:Object.entries(raw).map(([id,m]:[string,any])=>({...m,id:Number(id)}));
 if(roster.length>1000||roster.some((m:any)=>!Number.isSafeInteger(m?.id)||m.id<=0||typeof m.name!=='string'||!m.name||m.name.length>200||typeof m.position!=='string'||!m.position||m.position.length>200)||new Set(roster.map((m:any)=>m.id)).size!==roster.length) throw new ReportError(502,'Invalid roster source.');
 const rosterAt=deps.now();
 let outcome:WarOutcome='unknown'; let outcomeSource:'torn-rankedwarreport'|'unspecified'|'leadership-override'='unspecified';
 if(range.warId) {
   const war=(await fetchJson(`${range.warId}/rankedwarreport`))?.rankedwarreport;
   const factions=Array.isArray(war?.factions)?war.factions:Object.entries(war?.factions??{}).map(([id,m]:[string,any])=>({...m,id:Number(id)}));
   const ourFaction=factions.find((f:any)=>f?.id===auth.factionId);
   if(!ourFaction) throw new ReportError(403,'War does not include your faction.');
   // For a verified historical war, only that war's participant name is historical evidence.
   factionName=isFactionName(ourFaction.name)?ourFaction.name:undefined;
   if(!Number.isSafeInteger(war?.start)||!Number.isSafeInteger(war?.end)||war.start!==range.from||war.end!==range.to) throw new ReportError(400,'Selected range does not match the verified war.');
   if(Number.isSafeInteger(war.winner)&&war.winner>0) {outcome=war.winner===auth.factionId?'victory':'defeat';outcomeSource='torn-rankedwarreport';}
 }
 // Outcome supplied without a verified war is an explicit display override, not Torn evidence.
 if(range.warResult&&range.warResult!==outcome) {outcome=range.warResult;outcomeSource='leadership-override';}
 const events=await deps.readEvents(auth.factionId,range.from,range.to);
 if(events.attacks.length>100000||events.revives.length>100000) throw new ReportError(413,'Report range contains too many events. Choose a narrower range.');
 return generateSnapshot(events.attacks,events.revives,{factionId:auth.factionId,factionName,from:range.from,to:range.to,warId:range.warId??null,outcome,outcomeSource,rosterAt,generatedAt:deps.now(),roster:roster.map((m:any)=>({id:m.id,name:m.name,role:m.position})),coverage:{status:'unknown',attacks:events.attacks.length,revives:events.revives.length}});
}
