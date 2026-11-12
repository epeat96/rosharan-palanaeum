import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { runDbTransaction, type TransactionClient } from './db-transaction';
import { ImportJobError, initialStages, importRange, type ImportJob, type ImportOwner, type ImportStage, type ClaimedImportJob } from './import-job-types';
import { canManageReports, isFamilyMember } from './permissions';
import { AUTHORITY_REFRESH_MS, SESSION_IDLE_MS } from './session-service';

export const IMPORT_LEASE_MS = 60_000;
const active = new Set(['queued','running']);
type Row = Record<string, any>;
/** Ephemeral credential version: never stored in a job or exposed by the API. */
export interface ImportSessionFence extends ImportOwner { credential:string; tokenHash:string }
function checkSession(row:Row|undefined,owner:ImportOwner,fence:ImportSessionFence,now:number) {
  if(!row||fence.sessionId!==owner.sessionId||fence.userId!==owner.userId||fence.factionId!==owner.factionId
    ||row.credential!==fence.credential||row.token_hash!==fence.tokenHash||row.revoked_at!==null
    ||Number(row.expires_at)<=now||Number(row.last_seen_at)+SESSION_IDLE_MS<=now
    ||Number(row.verified_at)+AUTHORITY_REFRESH_MS<=now
    ||!isFamilyMember(row.authority)||!canManageReports(row.authority)||row.authority.id!==owner.userId||row.authority.factionId!==owner.factionId)
    throw new ImportJobError('Session credential changed or expired; retry the incomplete stage',401);
}
async function databaseNow(tx:TransactionClient) {
  return Number((await tx.query('SELECT extract(epoch FROM clock_timestamp())*1000 AS now')).rows[0].now);
}
function publicJob(row: Row): ImportJob {
  return { id:row.id,status:row.status,from:Number(row.range_from),to:Number(row.range_to),factionId:Number(row.faction_id),
    createdAt:Number(row.created_at),updatedAt:Number(row.updated_at),cancelRequested:row.cancel_requested,
    partial:row.status!=='completed' && Object.values(row.stages as ImportJob['stages']).some(s=>s.pages>0),stages:row.stages };
}
const scope = (owner: ImportOwner) => [owner.sessionId,owner.userId,owner.factionId];
const scopeSql = 'session_id=$1 AND user_id=$2 AND faction_id=$3';
const counts = async (tx: TransactionClient, factionId: number, range: {from:number;to:number}) => {
  const {rows}=await tx.query('SELECT kind,count(*)::integer AS n FROM import_ownership WHERE faction_id=$1 AND event_time BETWEEN $2 AND $3 GROUP BY kind',[factionId,range.from,range.to]);
  return {attacks:rows.find(r=>r.kind==='attacks')?.n??0,revives:rows.find(r=>r.kind==='revives')?.n??0};
};

/** Every page atomically commits raw rows, retention associations, counters and next cursor. */
export class ImportJobStore {
  constructor(private readonly pool: Pool) {}
  private tx<T>(work:(tx:TransactionClient)=>Promise<T>) { return runDbTransaction(this.pool,work); }
  /** Capture before decrypting/proving the page key, so a later replacement cannot be adopted. */
  async getSessionFence(owner:ImportOwner):Promise<ImportSessionFence> {
    const row=(await this.pool.query('SELECT credential,token_hash FROM sessions WHERE id=$1',[owner.sessionId])).rows[0];
    if(!row?.credential)throw new ImportJobError('Session credential unavailable; sign in before retrying',401);
    return {sessionId:owner.sessionId,userId:owner.userId,factionId:owner.factionId,credential:row.credential,tokenHash:row.token_hash};
  }
  private async lockFaction(tx:TransactionClient,factionId:number) {
    await tx.query('INSERT INTO import_faction_state(faction_id) VALUES($1) ON CONFLICT DO NOTHING',[factionId]);
    return (await tx.query('SELECT revision FROM import_faction_state WHERE faction_id=$1 FOR UPDATE',[factionId])).rows[0];
  }
  private async owned(tx:TransactionClient,owner:ImportOwner,id:string,lock=false) {
    const row=(await tx.query(`SELECT * FROM import_jobs WHERE ${scopeSql} AND id=$4${lock?' FOR UPDATE':''}`,[...scope(owner),id])).rows[0];
    if(!row) throw new ImportJobError('Import job not found',404);
    return row;
  }
  private async leased(tx:TransactionClient,id:string,token:string) {
    const row=(await tx.query('SELECT * FROM import_jobs WHERE id=$1 AND lease_token=$2 AND lease_until>$3 AND status=\'running\' FOR UPDATE',[id,token,Date.now()])).rows[0];
    if(!row) throw new ImportJobError('Import lease expired or was replaced');
    return row;
  }
  async start(owner:ImportOwner,range:{from:number;to:number}) {
    importRange(range);
    return this.tx(async tx=>{
      await this.lockFaction(tx,owner.factionId);
      const existing=(await tx.query(`SELECT * FROM import_jobs WHERE ${scopeSql} AND status IN ('queued','running') ORDER BY created_at DESC LIMIT 1`,scope(owner))).rows[0];
      if(existing) return {job:publicJob(existing),reused:true};
      const now=Date.now();
      const row=(await tx.query(`INSERT INTO import_jobs(id,session_id,user_id,faction_id,range_from,range_to,status,stages,created_at,updated_at)
        VALUES($1,$2,$3,$4,$5,$6,'queued',$7,$8,$8) RETURNING *`,[randomUUID(),...scope(owner),range.from,range.to,JSON.stringify(initialStages(range.from,now)),now])).rows[0];
      return {job:publicJob(row),reused:false};
    });
  }
  async list(owner:ImportOwner) {
    const {rows}=await this.pool.query(`SELECT * FROM import_jobs WHERE ${scopeSql} ORDER BY created_at DESC,id DESC LIMIT 20`,scope(owner));
    return rows.map(publicJob);
  }
  async get(owner:ImportOwner,id:string) {
    const {rows}=await this.pool.query(`SELECT * FROM import_jobs WHERE ${scopeSql} AND id=$4`,[...scope(owner),id]);
    return rows[0]?publicJob(rows[0]):null;
  }
  async claim(workerId:string):Promise<ClaimedImportJob|null> {
    return this.tx(async tx=>{
      const row=(await tx.query(`SELECT * FROM import_jobs WHERE status='queued' OR (status='running' AND lease_until<$1)
        ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1`,[Date.now()])).rows[0];
      if(!row)return null;
      const now=Date.now(),token=randomUUID();
      await tx.query("UPDATE import_jobs SET status='running',lease_token=$2,lease_until=$3,worker_id=$4,updated_at=$5 WHERE id=$1",[row.id,token,now+IMPORT_LEASE_MS,workerId.slice(0,100),now]);
      return {...publicJob({...row,status:'running',updated_at:now}),sessionId:row.session_id,userId:Number(row.user_id),leaseToken:token};
    });
  }
  async release(id:string,token:string) {
    await this.pool.query("UPDATE import_jobs SET status='queued',lease_token=NULL,lease_until=NULL,updated_at=$3 WHERE id=$1 AND lease_token=$2 AND status='running' AND lease_until>$3",[id,token,Date.now()]);
  }
  async heartbeat(id:string,token:string) {
    const result=await this.pool.query("UPDATE import_jobs SET lease_until=$3,updated_at=$4 WHERE id=$1 AND lease_token=$2 AND status='running' AND lease_until>$4 RETURNING cancel_requested",[id,token,Date.now()+IMPORT_LEASE_MS,Date.now()]);
    if(!result.rowCount)throw new ImportJobError('Import lease expired or was replaced');
    return !result.rows[0].cancel_requested;
  }
  async beginStage(id:string,token:string,stage:ImportStage) {
    return this.tx(async tx=>{
      const row=await this.leased(tx,id,token);
      if(row.cancel_requested)throw new ImportJobError('Import cancellation requested');
      if(row.stages[stage].status==='completed')return;
      row.stages[stage].status='running';row.stages[stage].updatedAt=Date.now();
      await tx.query('UPDATE import_jobs SET stages=$2,updated_at=$3 WHERE id=$1',[id,JSON.stringify(row.stages),Date.now()]);
    });
  }
  async commitPage(id:string,token:string,stage:ImportStage,items:Row[],next:number|null,fence:ImportSessionFence) {
    if(!['attacks','revives'].includes(stage)||!Array.isArray(items)||items.length>100)throw new ImportJobError('Invalid import page',400);
    if(!fence?.credential||!fence.tokenHash)throw new ImportJobError('Import page requires a live session credential',401);
    return this.tx(async tx=>{
      const identity=(await tx.query('SELECT faction_id FROM import_jobs WHERE id=$1',[id])).rows[0];
      if(!identity)throw new ImportJobError('Import job not found',404);
      await this.lockFaction(tx,Number(identity.faction_id));
      await tx.query("SELECT pg_advisory_xact_lock(hashtextextended('palanaeum:import-ownership:v1',0))");
      const row=await this.leased(tx,id,token);
      if(row.cancel_requested)throw new ImportJobError('Import cancellation requested');
      const progress=row.stages[stage];
      if(progress.status==='completed')throw new ImportJobError('Import stage already completed');
      if(stage==='revives' && row.stages.attacks.status!=='completed')throw new ImportJobError('Attacks must finish before revives');
      if(next!==null && (!Number.isSafeInteger(next)||next<=progress.checkpoint||next>Number(row.range_to)))throw new ImportJobError('Invalid import checkpoint',400);
      const timeKey=stage==='attacks'?'started':'timestamp';
      if(items.some(item=>!Number.isSafeInteger(item.id)||item.id<=0||!Number.isSafeInteger(item[timeKey])||item[timeKey]<Number(row.range_from)||item[timeKey]>Number(row.range_to)))throw new ImportJobError('Invalid import row or timestamp',502);
      const owner={sessionId:row.session_id,userId:Number(row.user_id),factionId:Number(row.faction_id)};
      // A real row lock conflicts with ordinary session revoke/replace UPDATEs, including
      // DML-only roles. Hold it through COMMIT; never perform network work in this transaction.
      const session=(await tx.query('SELECT * FROM sessions WHERE id=$1 FOR UPDATE',[row.session_id])).rows[0];
      // Read wall time only after acquiring the lock; query expressions can precede waits.
      checkSession(session,owner,fence,await databaseNow(tx));
      let inserted=0;
      if(items.length) {
        // Stage is a closed allowlist; values are always parameters. Shared event IDs do not imply shared ingestion ownership.
        const fresh=await tx.query(`INSERT INTO ${stage} SELECT * FROM jsonb_populate_recordset(NULL::${stage},$1::jsonb) ON CONFLICT DO NOTHING RETURNING id`,[JSON.stringify(items)]);
        inserted=fresh.rowCount??0;
        const freshIds=new Set(fresh.rows.map(r=>Number(r.id)));
        const duplicates=items.filter(item=>!freshIds.has(item.id)).map(item=>item.id);
        // Torn can confirm ranked-war status after an attack was first cached.
        // Preserve positive evidence and historical fields; refresh only the flag
        // for the same fight involving the importing faction, in this fenced page.
        const confirmed=stage==='attacks'?items.filter(item=>item.is_ranked_war===true &&
          [item.attacker_id,item.defender_id,item.attacker_faction_id,item.defender_faction_id]
            .every(value=>Number.isSafeInteger(value)&&value>0)):[];
        if(confirmed.length)await tx.query(`UPDATE attacks AS stored SET is_ranked_war=true
          FROM jsonb_populate_recordset(NULL::attacks,$1::jsonb) AS incoming
          WHERE stored.id=incoming.id AND stored.started=incoming.started
            AND stored.ended IS NOT DISTINCT FROM incoming.ended
            AND stored.attacker_id=incoming.attacker_id AND stored.defender_id=incoming.defender_id
            AND stored.attacker_faction_id=incoming.attacker_faction_id
            AND stored.defender_faction_id=incoming.defender_faction_id
            AND (incoming.attacker_faction_id=$2 OR incoming.defender_faction_id=$2)
            AND stored.is_ranked_war IS DISTINCT FROM true`,[JSON.stringify(confirmed),row.faction_id]);
        // Unknown preexisting raw rows are conservatively retained even when adopted after migration.
        if(duplicates.length)await tx.query(`INSERT INTO import_legacy_retention(kind,event_id)
          SELECT $1,r.id FROM ${stage} r WHERE r.id=ANY($2::bigint[]) AND NOT EXISTS
          (SELECT 1 FROM import_ownership o WHERE o.kind=$1 AND o.event_id=r.id) ON CONFLICT DO NOTHING`,[stage,duplicates]);
        await tx.query(`INSERT INTO import_ownership(kind,event_id,faction_id,event_time)
          SELECT $1,x.id,$2,x.event_time FROM jsonb_to_recordset($3::jsonb) AS x(id bigint,event_time bigint) ON CONFLICT DO NOTHING`,
          [stage,row.faction_id,JSON.stringify(items.map(item=>({id:item.id,event_time:item[timeKey]})))]);
      }
      const now=Date.now();
      Object.assign(progress,{status:next===null?'completed':'running',pages:progress.pages+1,rows:progress.rows+items.length,
        inserted:progress.inserted+inserted,duplicates:progress.duplicates+items.length-inserted,checkpoint:next,updatedAt:now,error:null});
      const complete=row.stages.attacks.status==='completed' && row.stages.revives.status==='completed';
      await tx.query(`UPDATE import_jobs SET stages=$2,status=$3,updated_at=$4,lease_until=$5 WHERE id=$1`,[id,JSON.stringify(row.stages),complete?'completed':'running',now,complete?null:now+IMPORT_LEASE_MS]);
      await tx.query('UPDATE import_faction_state SET revision=revision+1 WHERE faction_id=$1',[row.faction_id]);
      // Wall time can advance while writing or waiting for row locks. Expiry rolls back
      // the entire page, including raw rows, associations, revision and checkpoint.
      checkSession(session,owner,fence,await databaseNow(tx));
      return publicJob({...row,status:complete?'completed':'running',updated_at:now});
    });
  }
  async fail(id:string,token:string,stage:ImportStage,message:string) {
    return this.tx(async tx=>{
      const row=await this.leased(tx,id,token);
      if(row.cancel_requested)return this.finishCancelled(tx,row);
      // COMMIT may have succeeded even when the client lost its acknowledgement.
      // Never demote a persisted completed stage or replace its null terminal cursor.
      if(row.stages[stage].status==='completed'){
        await tx.query("UPDATE import_jobs SET status='queued',lease_token=NULL,lease_until=NULL,updated_at=$2 WHERE id=$1",[id,Date.now()]);
        return;
      }
      const now=Date.now();Object.assign(row.stages[stage],{status:'failed',error:message.slice(0,160),updatedAt:now});
      await tx.query("UPDATE import_jobs SET stages=$2,status='failed',updated_at=$3,lease_until=NULL WHERE id=$1",[id,JSON.stringify(row.stages),now]);
    });
  }
  private async finishCancelled(tx:TransactionClient,row:Row) {
    const now=Date.now();
    for(const stage of Object.values(row.stages) as ImportJob['stages'][ImportStage][])if(stage.status!=='completed'){stage.status='cancelled';stage.updatedAt=now;}
    await tx.query("UPDATE import_jobs SET status='cancelled',stages=$2,cancel_requested=true,lease_until=NULL,updated_at=$3 WHERE id=$1",[row.id,JSON.stringify(row.stages),now]);
    return publicJob({...row,status:'cancelled',cancel_requested:true,updated_at:now});
  }
  async settleCancellation(id:string,token:string) { return this.tx(async tx=>this.finishCancelled(tx,await this.leased(tx,id,token))); }
  async cancel(owner:ImportOwner,id:string) {
    return this.tx(async tx=>{
      const row=await this.owned(tx,owner,id,true);
      if(!active.has(row.status))return publicJob(row);
      if(row.status==='queued')return this.finishCancelled(tx,row);
      await tx.query('UPDATE import_jobs SET cancel_requested=true,updated_at=$2 WHERE id=$1',[id,Date.now()]);
      return publicJob({...row,cancel_requested:true,updated_at:Date.now()});
    });
  }
  async retry(owner:ImportOwner,id:string,stage:ImportStage) {
    return this.tx(async tx=>{
      await this.lockFaction(tx,owner.factionId);
      const row=await this.owned(tx,owner,id,true);
      if(!['failed','cancelled'].includes(row.status)||!['attacks','revives'].includes(stage)||row.stages[stage].status==='completed')throw new ImportJobError('Only an incomplete failed or cancelled stage can be retried');
      if(stage==='revives'&&row.stages.attacks.status!=='completed')throw new ImportJobError('Retry attacks first');
      const other=(await tx.query("SELECT id FROM import_jobs WHERE session_id=$1 AND faction_id=$2 AND status IN ('queued','running')",[owner.sessionId,owner.factionId])).rowCount;
      if(other)throw new ImportJobError('Another import is active');
      for(const key of ['attacks','revives'] as const)if(row.stages[key].status!=='completed'){row.stages[key].status='pending';row.stages[key].error=null;row.stages[key].updatedAt=Date.now();}
      await tx.query("UPDATE import_jobs SET stages=$2,status='queued',cancel_requested=false,lease_token=NULL,lease_until=NULL,updated_at=$3 WHERE id=$1",[id,JSON.stringify(row.stages),Date.now()]);
      return publicJob({...row,status:'queued',cancel_requested:false,updated_at:Date.now()});
    });
  }
  private async clearScope(tx:TransactionClient,owner:ImportOwner,range:{from:number;to:number}) {
    const state=await this.lockFaction(tx,owner.factionId);
    if((await tx.query("SELECT id FROM import_jobs WHERE faction_id=$1 AND status IN ('queued','running') LIMIT 1",[owner.factionId])).rowCount)throw new ImportJobError('Cancel or finish active faction imports before clearing');
    return {state,affected:await counts(tx,owner.factionId,range)};
  }
  async previewClear(owner:ImportOwner,range:{from:number;to:number}) {
    importRange(range);
    return this.tx(async tx=>{
      const {state,affected}=await this.clearScope(tx,owner,range);const id=randomUUID();
      await tx.query('DELETE FROM import_clear_previews WHERE expires_at<$1',[Date.now()]);
      await tx.query(`INSERT INTO import_clear_previews(id,session_id,user_id,faction_id,range_from,range_to,revision,counts,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [id,...scope(owner),range.from,range.to,state.revision,JSON.stringify(affected),Date.now()+300_000]);
      return {scope:{factionId:owner.factionId,...range},counts:affected,confirmation:id};
    });
  }
  async clear(owner:ImportOwner,range:{from:number;to:number},confirmation:string) {
    importRange(range);
    return this.tx(async tx=>{
      const {state,affected}=await this.clearScope(tx,owner,range);
      const preview=(await tx.query(`SELECT * FROM import_clear_previews WHERE ${scopeSql} AND id=$4 FOR UPDATE`,[...scope(owner),confirmation])).rows[0];
      if(!preview||Number(preview.expires_at)<Date.now()||Number(preview.range_from)!==range.from||Number(preview.range_to)!==range.to||String(preview.revision)!==String(state.revision)||JSON.stringify(preview.counts)!==JSON.stringify(affected))throw new ImportJobError('Clear preview expired or changed; preview the scope again');
      // One bounded DB lock serializes raw retention decisions across all faction writers.
      // Counts are aggregated inside PostgreSQL; a large clear never returns event ID arrays to Node.
      await tx.query("SELECT pg_advisory_xact_lock(hashtextextended('palanaeum:import-ownership:v1',0))");
      const deleted={attacks:0,revives:0};
      for(const kind of ['attacks','revives'] as const){
        const result=await tx.query(`WITH removed AS (
          DELETE FROM import_ownership WHERE kind=$1 AND faction_id=$2 AND event_time BETWEEN $3 AND $4 RETURNING event_id
        ), purged AS (
          DELETE FROM ${kind} r WHERE r.id IN(SELECT event_id FROM removed)
          AND NOT EXISTS(SELECT 1 FROM import_ownership o WHERE o.kind=$1 AND o.event_id=r.id AND o.faction_id<>$2)
          AND NOT EXISTS(SELECT 1 FROM import_legacy_retention l WHERE l.kind=$1 AND l.event_id=r.id) RETURNING id
        ) SELECT count(*)::integer AS n FROM purged`,[kind,owner.factionId,range.from,range.to]);
        deleted[kind]=result.rows[0].n;
      }
      await tx.query('DELETE FROM import_clear_previews WHERE id=$1',[confirmation]);
      await tx.query('UPDATE import_faction_state SET revision=revision+1 WHERE faction_id=$1',[owner.factionId]);
      return {scope:{factionId:owner.factionId,...range},removed:affected,deleted};
    });
  }
}
