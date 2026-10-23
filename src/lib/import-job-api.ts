import { getUserAuth, requireFreshUserAuth, getRequestSessionId, getRequestTornKey, authRequestId } from './auth';
import { canManageReports, isFamilyMember, jsonResponse, type UserAuth } from './permissions';
import { readJsonBody, RequestBodyError } from './request-body';
import { ImportError, verifyImportCredential, type ImportFetcher } from './import-credential';
import { ImportJobError, importRange, type ImportOwner, type ImportStage } from './import-job-types';
import { ImportJobStore } from './import-job-store';
import { RequestLimitError } from './request-limits';
import { UpstreamError } from './upstream-fetch';
import { recordSecurityEvent, type SecurityEvent } from './security-events';

interface ApiDependencies {
  getAuth?:(request:Request)=>Promise<UserAuth|null>;
  getFreshAuth?:(request:Request)=>Promise<UserAuth|null>;
  getSessionId?:(request:Request)=>Promise<string|null>;
  getKey?:(request:Request)=>Promise<string|null>;
  getStore?:()=>ImportJobStore|Promise<ImportJobStore>;
  fetchApi?:ImportFetcher;
  recordEvent?:(event:SecurityEvent)=>Promise<void>;
}
const uuid=(value:string)=>/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
function object(value:unknown):Record<string,unknown> {
  if(!value||typeof value!=='object'||Array.isArray(value))throw new ImportJobError('Expected a JSON object',400);
  return value as Record<string,unknown>;
}
function keys(body:Record<string,unknown>,allowed:string[]) {
  if(Object.keys(body).some(key=>!allowed.includes(key)))throw new ImportJobError('Unexpected request field',400);
}
export function createImportJobApi(deps:ApiDependencies={}) {
  const getAuth=deps.getAuth??getUserAuth,getFreshAuth=deps.getFreshAuth??requireFreshUserAuth;
  const getSessionId=deps.getSessionId??getRequestSessionId,getKey=deps.getKey??getRequestTornKey;
  const record=deps.recordEvent??recordSecurityEvent;
  const getStore=deps.getStore??(async()=>new ImportJobStore((await import('./db')).getPool()));
  const body=async(request:Request)=>object(await readJsonBody(request,{maxBytes:16384,timeoutMs:5000}));
  async function owner(request:Request,fresh=true):Promise<{auth:UserAuth;owner:ImportOwner}> {
    const auth=await (fresh?getFreshAuth:getAuth)(request);
    if(!isFamilyMember(auth))throw new ImportJobError('Reauthentication required',401);
    if(!canManageReports(auth))throw new ImportJobError('Commander rank or above required',403);
    const sessionId=await getSessionId(request);
    if(!sessionId)throw new ImportJobError('Reauthentication required',401);
    return {auth,owner:{sessionId,userId:auth.id,factionId:auth.factionId}};
  }
  function failure(error:unknown,requestId:string) {
    const known=error instanceof ImportJobError||error instanceof RequestBodyError||error instanceof ImportError||error instanceof RequestLimitError||error instanceof UpstreamError;
    const response=jsonResponse({ok:false,error:known?error.message:'Unable to complete import request',requestId},known?error.status:500,requestId);
    if(error instanceof RequestLimitError)response.headers.set('Retry-After',String(error.retryAfter));
    return response;
  }
  async function route(request:Request,work:(requestId:string)=>Promise<Response>) {
    const requestId=authRequestId(request);
    try{return await work(requestId);}catch(error){return failure(error,requestId);}
  }
  return {
    list:(request:Request)=>route(request,async id=>{
      const current=await owner(request);
      return jsonResponse({ok:true,jobs:await (await getStore()).list(current.owner)},200,id);
    }),
    start:(request:Request)=>route(request,async id=>{
      const current=await owner(request);const value=await body(request);keys(value,['from','to']);const range=importRange(value);
      const key=await getKey(request);if(!key)throw new ImportJobError('Reauthentication required',401);
      await verifyImportCredential(key,current.auth,deps.fetchApi);
      const result=await (await getStore()).start(current.owner,range);
      return jsonResponse({ok:true,...result},202,id);
    }),
    get:(request:Request,jobId:string)=>route(request,async id=>{
      const current=await owner(request);if(!uuid(jobId))throw new ImportJobError('Import job not found',404);
      const job=await (await getStore()).get(current.owner,jobId);if(!job)throw new ImportJobError('Import job not found',404);
      return jsonResponse({ok:true,job},200,id);
    }),
    cancel:(request:Request,jobId:string)=>route(request,async id=>{
      const current=await owner(request);if(!uuid(jobId))throw new ImportJobError('Import job not found',404);
      keys(await body(request),[]);
      return jsonResponse({ok:true,job:await (await getStore()).cancel(current.owner,jobId)},200,id);
    }),
    retry:(request:Request,jobId:string)=>route(request,async id=>{
      const current=await owner(request);if(!uuid(jobId))throw new ImportJobError('Import job not found',404);
      const value=await body(request);keys(value,['stage']);
      if(typeof value.stage!=='string'||!['attacks','revives'].includes(value.stage))throw new ImportJobError('Expected stage attacks or revives',400);
      const key=await getKey(request);if(!key)throw new ImportJobError('Reauthentication required',401);
      await verifyImportCredential(key,current.auth,deps.fetchApi);
      return jsonResponse({ok:true,job:await (await getStore()).retry(current.owner,jobId,value.stage as ImportStage)},200,id);
    }),
    clear:(request:Request)=>route(request,async id=>{
      let current:Awaited<ReturnType<typeof owner>>|undefined;let range:{from:number;to:number}|undefined;
      try{
        current=await owner(request,true);
        if(!canManageReports(current.auth))throw new ImportJobError('Faction leadership required',403);
        const value=await body(request);keys(value,['action','from','to','confirmation']);range=importRange(value);
        if(value.action!=='preview'&&value.action!=='clear')throw new ImportJobError('Expected action preview or clear',400);
        if(value.action==='preview')return jsonResponse({ok:true,...await (await getStore()).previewClear(current.owner,range)},200,id);
        if(typeof value.confirmation!=='string'||!uuid(value.confirmation))throw new ImportJobError('An explicit valid preview confirmation is required',400);
        const result=await (await getStore()).clear(current.owner,range,value.confirmation);
        await record({event:'purge',action:'raw_data_purge',outcome:'success',actorId:current.auth.id,factionId:current.auth.factionId,requestId:id,
          scope:{type:'faction',...range,...result.removed}});
        return jsonResponse({ok:true,...result},200,id);
      }catch(error){
        const denied=(error instanceof ImportJobError||error instanceof RequestBodyError)&&error.status<500;
        await record({event:'purge',action:'raw_data_purge',outcome:denied?'denied':'failure',actorId:current?.auth.id,factionId:current?.auth.factionId,
          requestId:id,scope:current?{type:'faction',...range}:undefined});
        throw error;
      }
    }),
  };
}
export const importJobApi=createImportJobApi();
