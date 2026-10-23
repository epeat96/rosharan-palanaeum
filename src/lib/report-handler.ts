import { apiError, canManageReports, jsonResponse, parseReportRange, serverError, type UserAuth } from './permissions';
import { readJsonBody, RequestBodyError } from './request-body';
import { parseReportName, parseWarResult, ValidationError } from './api-validation';
import { ReportError, openSnapshot, overrideOutcome, sealSnapshot, type Snapshot } from './report-snapshot';
import type { ReportStore, HistoryQuery } from './report-store';
import { recordSecurityEvent, securityRequestId, type SecurityEvent } from './security-events';
import type { LiveRange } from './report-live';
import { liveSnapshotCache } from './report-cache';
import { ImportError } from './import-credential';
import { RequestLimitError } from './request-limits';
import { UpstreamError } from './upstream-fetch';
interface Dependencies {
 auth:(r:Request)=>Promise<UserAuth|null>;freshAuth:(r:Request)=>Promise<UserAuth|null>;key:(r:Request)=>Promise<string|null>;
 audit?:(event:SecurityEvent)=>Promise<void>;requestId?:(request:Request)=>string;
 store:ReportStore;secret:Uint8Array;live:(auth:UserAuth,key:string|null,range:LiveRange)=>Promise<Snapshot>;
}
const idPattern=/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const validId=(id:any):string=>{if(typeof id!=='string'||!idPattern.test(id)) throw new ReportError(400,'Invalid report ID.');return id;};
const positive=(n:any):number=>{if(!Number.isSafeInteger(n)||n<1) throw new ReportError(400,'Invalid report revision.');return n;};
const queryInteger=(s:string|null,fallback:number)=>{if(s===null)return fallback;if(!/^\d+$/.test(s)||!Number.isSafeInteger(Number(s)))throw new ReportError(400,'Invalid pagination or revision.');return Number(s);};
function page(url:URL){return {limit:queryInteger(url.searchParams.get('limit'),25),offset:queryInteger(url.searchParams.get('offset'),0)};}
export function createReportHandlers(d:Dependencies) {
 const contexts=new WeakMap<Request,{requestId:string;action?:SecurityEvent['action'];actor?:UserAuth}>();
 const guard=(fn:(request:Request,ref?:string)=>Promise<Response>,action?:SecurityEvent['action'])=>async(request:Request,ref?:string)=>{
  const context={requestId:d.requestId?.(request)??securityRequestId(),action,actor:undefined as UserAuth|undefined};contexts.set(request,context);
  let response:Response;
  try{response=await fn(request,ref);}catch(e){
   if(e instanceof ReportError||e instanceof RequestBodyError||e instanceof ValidationError||e instanceof ImportError||e instanceof RequestLimitError||e instanceof UpstreamError){response=e instanceof ReportError && e.existing ? jsonResponse({error:e.message,requestId:context.requestId,existing:e.existing},e.status,context.requestId) : apiError(e.message,e.status,context.requestId);if(e instanceof RequestLimitError)response.headers.set('Retry-After',String(e.retryAfter));}
   else response=serverError('Report operation',context.requestId);
  }
  response.headers.set('X-Request-Id',context.requestId);
  if(context.action)await(d.audit??recordSecurityEvent)({event:'report',action:context.action,outcome:response.status<400?'success':response.status<500?'denied':'failure',requestId:context.requestId,actorId:context.actor?.id,factionId:context.actor?.factionId,...(context.actor?{scope:{type:'faction' as const}}:{})});
  contexts.delete(request);return response;
 };
 const authorize=async(request:Request,write=false)=>{const auth=await(write?d.freshAuth(request):d.auth(request));if(auth)contexts.get(request)!.actor=auth;if(!auth)throw new ReportError(401,'Unauthorized');if(write&&!canManageReports(auth))throw new ReportError(403,'Forbidden');return auth;};
 return {
  live:guard(async request=>{
   const auth=await authorize(request,true);const url=new URL(request.url);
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
   contexts.get(request)!.action=({create:'report_create',replace:'report_replace',version:'report_version'} as const)[b.operation as 'create'|'replace'|'version'];
   const name=parseReportName(b.name);
   const id=b.operation==='create'?undefined:validId(b.id);const expectedRevision=b.operation==='create'?undefined:positive(b.expectedRevision);
   let snapshot=await openSnapshot(b.snapshotToken,auth.factionId,d.secret);
   if(b.warResult!==undefined){const outcome=parseWarResult(b.warResult);if(outcome!==snapshot.warResult)snapshot=overrideOutcome(snapshot,outcome);}
   const saved=await d.store.save(auth,{name,operation:b.operation,id,expectedRevision,snapshot});return jsonResponse({ok:true,...saved});
  },'report_create'),
  load:guard(async(request,id)=>{const auth=await authorize(request);const url=new URL(request.url);const revision=url.searchParams.has('revision')?positive(queryInteger(url.searchParams.get('revision'),0)):undefined;return jsonResponse(await d.store.load(auth.factionId,validId(id),revision));}),
  loadName:guard(async(request,name)=>{const auth=await authorize(request);return jsonResponse(await d.store.load(auth.factionId,parseReportName(name),undefined,true));}),
  archive:guard(async(request,id)=>{
   const auth=await authorize(request,true);const b:any=await readJsonBody(request,{maxBytes:16384,timeoutMs:10000});
   if(!b||!['archive','restore'].includes(b.operation)||Object.keys(b).some(k=>!['operation','expectedRevision'].includes(k)))throw new ReportError(400,'Use archive or restore with expectedRevision.');
   contexts.get(request)!.action=b.operation==='restore'?'report_restore':'report_archive';
   return jsonResponse({ok:true,...await d.store.archive(auth,validId(id),positive(b.expectedRevision),b.operation==='archive')});
  },'report_archive'),
  deleteName:guard(async(request,name)=>{
   const auth=await authorize(request,true);const revision=positive(queryInteger(new URL(request.url).searchParams.get('expectedRevision'),0));
   const current=await d.store.load(auth.factionId,parseReportName(name),undefined,true);
   return jsonResponse({ok:true,...await d.store.archive(auth,current.report.id,revision,true)});
  },'report_archive'),
  history:guard(async(request,id)=>{const auth=await authorize(request);const q=page(new URL(request.url));const rows=await d.store.history(auth.factionId,validId(id),q);const response=jsonResponse(rows);response.headers.set('X-Has-More',String(rows.hasMore));return response;}),
 };
}
