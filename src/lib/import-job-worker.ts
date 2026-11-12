import type { ImportJobStore } from './import-job-store';
import { IMPORT_PAGE_PAUSE_MS } from './import-pacing';
import type { ClaimedImportJob, ImportStage } from './import-job-types';
import { ImportError, verifyWarImportCredential, retryAfterSeconds, type ImportFetcher } from './import-credential';
import { flattenAttackToDrizzle, flattenReviveToDrizzle } from './import-mappers';
import { getFromParam, getNextUrl, validatePaginationUrl, sleep } from './torn-pagination';
import { RequestLimitError } from './request-limits';
import { UpstreamError } from './upstream-fetch';
import { fetchTornApi, registerTornKeyOwner } from './torn-api';

export interface WorkerOptions {
  getCredential(sessionId:string,userId:number,factionId:number):Promise<string|null>;
  fetchApi?:ImportFetcher; delay?:(ms:number)=>Promise<void>; shouldStop?:()=>boolean;
}
function safeFailure(error:unknown) {
  // Never persist arbitrary exception text: URLs and SQL can contain keys/personal data.
  if(error instanceof RequestLimitError)return 'Torn rate limit reached; retry this stage after cooldown';
  if(error instanceof ImportError||error instanceof UpstreamError)return error.message.slice(0,160);
  return 'Import page could not be processed; committed pages are retained';
}
/** Runs independently of request/response lifetime. Only committed next cursors are resumed. */
export async function runImportJob(store:ImportJobStore,job:ClaimedImportJob,options:WorkerOptions) {
  const fetchApi=options.fetchApi??fetchTornApi,delay=options.delay??sleep;
  let stage:ImportStage=job.stages.attacks.status==='completed'?'revives':'attacks';
  let leaseLost=false,beating=false,cancelled=false;
  const beat=async()=>{
    if(beating)return;beating=true;
    try {cancelled=!(await store.heartbeat(job.id,job.leaseToken));}catch {leaseLost=true;}finally{beating=false;}
  };
  const heartbeat=setInterval(()=>void beat(),10_000);heartbeat.unref();
  try {
    for(const key of ['attacks','revives'] as const){
      stage=key;
      if(job.stages[stage].status==='completed')continue;
      await store.beginStage(job.id,job.leaseToken,stage);
      let cursor=job.stages[stage].checkpoint;
      if(cursor===null)throw new ImportError('Incomplete stage has no checkpoint');
      while(cursor!==null){
        await beat();
        if(leaseLost)return;
        if(cancelled){await store.settleCancellation(job.id,job.leaseToken);return;}
        if(options.shouldStop?.()){await store.release(job.id,job.leaseToken);return;}
        const sessionFence=await store.getSessionFence(job);
        // Session owner decrypts only exact live actor/faction; credentials are never persisted here.
        const apiKey=await options.getCredential(job.sessionId,job.userId,job.factionId);
        if(!apiKey)throw new ImportError('Session expired, revoked or no longer authorized; sign in before retrying',401);
        await verifyWarImportCredential(apiKey,{id:job.userId,factionId:job.factionId},fetchApi);
        registerTornKeyOwner(apiKey,job.userId);
        const url=new URL(validatePaginationUrl(`?from=${cursor}`,stage,job));url.searchParams.set('key',apiKey);
        const response=await fetchApi(url.toString(),apiKey);
        if(response.status===429)throw new RequestLimitError(retryAfterSeconds(response));
        if(!response.ok)throw new ImportError('Torn import service unavailable; retry the incomplete stage');
        const data=await response.json().catch(()=>{throw new ImportError('Invalid Torn import response');});
        if(data?.error?.code===5)throw new RequestLimitError(retryAfterSeconds(response));
        if(!data||data.error)throw new ImportError('Torn rejected the import; verify key permissions');
        const items=data[stage];
        if(!Array.isArray(items)||items.length>100||items.some(item=>!item||!Number.isSafeInteger(item.id)||item.id<=0))throw new ImportError('Invalid Torn import rows');
        let nextCursor:number|null=null;
        const next=getNextUrl(data);
        if(next!==null){
          nextCursor=getFromParam(validatePaginationUrl(next,stage,job));
          if(nextCursor===cursor&&items.length<100)nextCursor=cursor===job.to?null:cursor+1;
          if(nextCursor!==null&&nextCursor<=cursor)throw new ImportError('Torn pagination did not advance; retry without skipping rows');
          if(nextCursor!==null&&nextCursor>job.to)nextCursor=null;
        }
        const timeKey=stage==='attacks'?'started':'timestamp';
        if(items.some(item=>!Number.isSafeInteger(item[timeKey])||item[timeKey]<=0))throw new ImportError('Invalid Torn import timestamps');
        // Torn can return a fight that ended inside the range but started before
        // it. Reports score by start time. Filter those boundary rows without
        // changing the upstream page size or cursor used for pagination above.
        const inRange=items.filter(item=>item[timeKey]>=job.from&&item[timeKey]<=job.to);
        const rows=stage==='attacks'?inRange.map(flattenAttackToDrizzle):inRange.map(flattenReviveToDrizzle);
        // Recheck revocation/expiry and upstream owner/faction immediately before the write.
        // If key rotated during the page, replay with the new verified key instead of committing old work.
        await verifyWarImportCredential(apiKey,{id:job.userId,factionId:job.factionId},fetchApi);
        const currentKey=await options.getCredential(job.sessionId,job.userId,job.factionId);
        if(!currentKey||currentKey!==apiKey)throw new ImportError('Session credential changed; retry the incomplete stage',401);
        if(leaseLost)return;
        await store.commitPage(job.id,job.leaseToken,stage,rows,nextCursor,sessionFence);
        cursor=nextCursor;
        // Pace across pages AND stages, reserving owner budget for fresh UI proofs.
        if(cursor!==null||stage==='attacks')await delay(IMPORT_PAGE_PAUSE_MS);
      }
    }
  }catch(error){
    if(!leaseLost) {
      // A lost/expired lease cannot overwrite a newer worker's progress.
      try {await store.fail(job.id,job.leaseToken,stage,safeFailure(error));}catch { /* lease recovery owns unresolved work */ }
    }
  }finally{clearInterval(heartbeat);}
}
