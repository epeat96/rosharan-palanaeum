import { apiError, canManageReports, jsonResponse, parseReportRange, serverError, type UserAuth } from './permissions';
import { readJsonBody, RequestBodyError } from './request-body';
import { parseReportName, parseWarResult, ValidationError } from './api-validation';
import { ReportError, openSnapshot, overrideOutcome, sealSnapshot, type Snapshot } from './report-snapshot';
import type { ReportStore, HistoryQuery } from './report-store';
import type { LiveRange } from './report-live';
import { liveSnapshotCache } from './report-cache';
import { ImportError } from './import-credential';
import { RequestLimitError } from './request-limits';
import { UpstreamError } from './upstream-fetch';
interface Dependencies {
 auth:(r:Request)=>Promise<UserAuth|null>;freshAuth:(r:Request)=>Promise<UserAuth|null>;key:(r:Request)=>Promise<string|null>;
 store:ReportStore;secret:Uint8Array;live:(auth:UserAuth,key:string|null,range:LiveRange)=>Promise<Snapshot>;
}
const idPattern=/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const validId=(id:any):string=>{if(typeof id!=='string'||!idPattern.test(id)) throw new ReportError(400,'Invalid report ID.');return id;};
const positive=(n:any):number=>{if(!Number.isSafeInteger(n)||n<1) throw new ReportError(400,'Invalid report revision.');return n;};
const queryInteger=(s:string|null,fallback:number)=>{if(s===null)return fallback;if(!/^\d+$/.test(s)||!Number.isSafeInteger(Number(s)))throw new ReportError(400,'Invalid pagination or revision.');return Number(s);};
function page(url:URL){return {limit:queryInteger(url.searchParams.get('limit'),25),offset:queryInteger(url.searchParams.get('offset'),0)};}
export function createReportHandlers(d:Dependencies) {
 const guard=(fn:(request:Request,ref?:string)=>Promise<Response>)=>async(request:Request,ref?:string)=>{
  try{return await fn(request,ref);}catch(e){
   if(e instanceof ReportError||e instanceof RequestBodyError||e instanceof ValidationError||e instanceof ImportError||e instanceof RequestLimitError||e instanceof UpstreamError){const response=apiError(e.message,e.status);if(e instanceof RequestLimitError)response.headers.set('Retry-After',String(e.retryAfter));return response;}
   return serverError('Report operation');
  }
 };
 const authorize=async(request:Request,write=false)=>{const auth=await(write?d.freshAuth(request):d.auth(request));if(!auth)throw new ReportError(401,'Unauthorized');if(write&&!canManageReports(auth))throw new ReportError(403,'Forbidden');return auth;};
 return {
  live:guard(async request=>{
   const auth=await authorize(request);const url=new URL(request.url);
   const range=parseReportRange(url.searchParams.get('from'),url.searchParams.get('to'));if(!range)throw new ReportError(400,'Invalid report time range.');
   const warId=url.searchParams.has('warId')?positive(queryInteger(url.searchParams.get('warId'),0)):undefined;
   const warResult=url.searchParams.has('warResult')?parseWarResult(url.searchParams.get('warResult')):undefined;
   if(warResult && !canManageReports(auth)) throw new ReportError(403,'Only leadership can override the outcome.');
   const snapshot=await d.live(auth,await d.key(request),{...range,warId,warResult});
   return jsonResponse({...snapshot,snapshotToken:await sealSnapshot(snapshot,d.secret),snapshotId:liveSnapshotCache.put(snapshot)});
  }),
  list:guard(async request=>{
   const auth=await authorize(request);const url=new URL(request.url);
   const q:HistoryQuery={...page(url),q:url.searchParams.get('q')??'',sort:(url.searchParams.get('sort')??'updated') as any,direction:(url.searchParams.get('direction')??'desc') as any,archived:(url.searchParams.get('archived')??'active') as any};
   const result=await d.store.list(auth.factionId,q);const response=jsonResponse(result.rows);response.headers.set('X-Has-More',String(result.hasMore));return response;
  }),
  save:guard(async request=>{
   const auth=await authorize(request,true);
   // Signed payload contains bounded roster/metrics and frozen award variants, never raw events.
   const b:any=await readJsonBody(request,{maxBytes:1600000,timeoutMs:10000});
   if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['name','operation','snapshotToken','id','expectedRevision','warResult'].includes(k))||!['create','replace','version'].includes(b.operation)||typeof b.snapshotToken!=='string')throw new ReportError(400,'A signed snapshot and explicit report operation are required.');
   const name=parseReportName(b.name);
   const id=b.operation==='create'?undefined:validId(b.id);const expectedRevision=b.operation==='create'?undefined:positive(b.expectedRevision);
   let snapshot=await openSnapshot(b.snapshotToken,auth.factionId,d.secret);
   if(b.warResult!==undefined){const outcome=parseWarResult(b.warResult);if(outcome!==snapshot.warResult)snapshot=overrideOutcome(snapshot,outcome);}
   const saved=await d.store.save(auth,{name,operation:b.operation,id,expectedRevision,snapshot});return jsonResponse({ok:true,...saved});
  }),
  load:guard(async(request,id)=>{const auth=await authorize(request);const url=new URL(request.url);const revision=url.searchParams.has('revision')?positive(queryInteger(url.searchParams.get('revision'),0)):undefined;return jsonResponse(await d.store.load(auth.factionId,validId(id),revision));}),
  loadName:guard(async(request,name)=>{const auth=await authorize(request);return jsonResponse(await d.store.load(auth.factionId,parseReportName(name),undefined,true));}),
  archive:guard(async(request,id)=>{
   const auth=await authorize(request,true);const b:any=await readJsonBody(request,{maxBytes:16384,timeoutMs:10000});
   if(!b||!['archive','restore'].includes(b.operation)||Object.keys(b).some(k=>!['operation','expectedRevision'].includes(k)))throw new ReportError(400,'Use archive or restore with expectedRevision.');
   return jsonResponse({ok:true,...await d.store.archive(auth,validId(id),positive(b.expectedRevision),b.operation==='archive')});
  }),
  deleteName:guard(async(request,name)=>{
   const auth=await authorize(request,true);const revision=positive(queryInteger(new URL(request.url).searchParams.get('expectedRevision'),0));
   const current=await d.store.load(auth.factionId,parseReportName(name),undefined,true);
   return jsonResponse({ok:true,...await d.store.archive(auth,current.report.id,revision,true)});
  }),
  history:guard(async(request,id)=>{const auth=await authorize(request);const q=page(new URL(request.url));const rows=await d.store.history(auth.factionId,validId(id),q);const response=jsonResponse(rows);response.headers.set('X-Has-More',String(rows.hasMore));return response;}),
 };
}
