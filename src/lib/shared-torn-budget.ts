import {createHash,randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import {runDbTransaction,type TransactionClient} from './db-transaction';
import {RequestLimitError} from './request-limits';
import {UpstreamError} from './upstream-fetch';
const keyHash=(key:string)=>createHash('sha256').update(key).digest('hex');
const WINDOW=60_000,ALIAS_TTL=300_000,MAX_ALIASES=1024,MAX_REQUESTS=10000,MAX_COOLDOWNS=2048;
/** Cross-process owner budget. Serial admission never queues on rate exhaustion; only short DB locks wait. */
export class SharedTornBudget {
 constructor(private readonly pool:Pool,private readonly now:()=>number=Date.now){}
 private async tx<T>(work:(tx:TransactionClient,now:number)=>Promise<T>):Promise<T>{
  try{return await runDbTransaction(this.pool,async tx=>{
   await tx.query("SELECT pg_advisory_xact_lock(hashtextextended('palanaeum:torn-budget:v1',0))");
   const now=this.now();
   // Tables have hard caps, so cleanup work is bounded even under cold-key churn.
   await tx.query('DELETE FROM torn_shared_reservations WHERE requested_at<=$1',[now-WINDOW]);
   await tx.query('DELETE FROM torn_shared_aliases WHERE touched_at<=$1',[now-ALIAS_TTL]);
   await tx.query('DELETE FROM torn_shared_cooldowns WHERE until_at<=$1',[now]);
   return work(tx,now);
  });}catch(error){
   if(error instanceof RequestLimitError||error instanceof UpstreamError)throw error;
   throw new UpstreamError('Shared Torn request budget unavailable; retry later',503);
  }
 }
 private async alias(tx:TransactionClient,key:string,now:number){
  const row=(await tx.query('UPDATE torn_shared_aliases SET touched_at=$2 WHERE key_hash=$1 RETURNING owner_id',[key,now])).rows[0];
  return row?Number(row.owner_id):null;
 }
 async reserve(apiKey:string){
  const key=keyHash(apiKey);
  return this.tx(async(tx,now)=>{
   const owner=await this.alias(tx,key,now);
   const identities=['global',`key:${key}`,...(owner===null?[]:[`owner:${owner}`])];
   const cooldown=(await tx.query('SELECT max(until_at)::float8 AS until FROM torn_shared_cooldowns WHERE identity=ANY($1::text[])',[identities])).rows[0]?.until;
   if(cooldown>now)throw new RequestLimitError(Math.max(1,Math.ceil((cooldown-now)/1000)));
   const row=(await tx.query(`SELECT count(*)::integer AS total,
    count(*) FILTER(WHERE key_hash=$1)::integer AS key_count,
    count(*) FILTER(WHERE owner_id=$2)::integer AS owner_count,
    count(*) FILTER(WHERE was_bootstrap)::integer AS bootstrap,
    count(*) FILTER(WHERE was_bootstrap AND key_hash=$1)::integer AS bootstrap_key
    FROM torn_shared_reservations`,[key,owner])).rows[0];
   if(row.total>=MAX_REQUESTS||row.key_count>=80||(owner!==null?row.owner_count>=60:row.bootstrap>=20||row.bootstrap_key>=10))throw new RequestLimitError(60);
   await tx.query('INSERT INTO torn_shared_reservations(id,key_hash,owner_id,was_bootstrap,requested_at) VALUES($1,$2,$3,$4,$5)',[randomUUID(),key,owner,owner===null,now]);
  });
 }
 async register(apiKey:string,userId:number){
  if(!Number.isSafeInteger(userId)||userId<=0)throw new UpstreamError('Invalid Torn owner proof');
  const key=keyHash(apiKey);
  return this.tx(async(tx,now)=>{
   const existing=(await tx.query('SELECT owner_id FROM torn_shared_aliases WHERE key_hash=$1',[key])).rows[0];
   if(existing&&Number(existing.owner_id)!==userId)throw new UpstreamError('Conflicting Torn owner proof');
   if(!existing&&Number((await tx.query('SELECT count(*) AS n FROM torn_shared_aliases')).rows[0].n)>=MAX_ALIASES)throw new RequestLimitError(60);
   await tx.query('INSERT INTO torn_shared_aliases(key_hash,owner_id,touched_at) VALUES($1,$2,$3) ON CONFLICT(key_hash) DO UPDATE SET touched_at=EXCLUDED.touched_at',[key,userId,now]);
   // Proof transfers previous bootstrap reservations without resetting any owner's other-key history.
   await tx.query('UPDATE torn_shared_reservations SET owner_id=$2 WHERE key_hash=$1 AND owner_id IS NULL',[key,userId]);
   const cooldown=(await tx.query('SELECT until_at FROM torn_shared_cooldowns WHERE identity=$1',[`key:${key}`])).rows[0];
   if(cooldown)await this.block(tx,`owner:${userId}`,Number(cooldown.until_at));
  });
 }
 private async block(tx:TransactionClient,identity:string,until:number){
  const count=Number((await tx.query('SELECT count(*) AS n FROM torn_shared_cooldowns')).rows[0].n);
  if(count>=MAX_COOLDOWNS)identity='global';
  await tx.query('INSERT INTO torn_shared_cooldowns(identity,until_at) VALUES($1,$2) ON CONFLICT(identity) DO UPDATE SET until_at=GREATEST(torn_shared_cooldowns.until_at,EXCLUDED.until_at)',[identity,until]);
 }
 async noteResponse(apiKey:string,status:number,errorCode?:number,retryAfter?:string|null){
  if(status!==429&&![1,2,5,10,13,18].includes(errorCode??-1)&&status!==401)return;
  const key=keyHash(apiKey);
  return this.tx(async(tx,now)=>{
   const owner=await this.alias(tx,key,now);
   const seconds=retryAfter&&/^\d+$/.test(retryAfter)?Math.min(3600,Math.max(1,Number(retryAfter))):60;
   await this.block(tx,owner===null?`key:${key}`:`owner:${owner}`,now+seconds*1000);
   if(status===401||[1,2,10,13,18].includes(errorCode??-1))await tx.query('DELETE FROM torn_shared_aliases WHERE key_hash=$1',[key]);
  });
 }
 async forget(apiKey:string){
  return this.tx(async tx=>{await tx.query('DELETE FROM torn_shared_aliases WHERE key_hash=$1',[keyHash(apiKey)]);});
 }
}
