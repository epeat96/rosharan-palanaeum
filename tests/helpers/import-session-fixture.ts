import type {Pool} from 'pg';
import {ImportJobStore, type ImportSessionFence} from '../../src/lib/import-job-store';
import type {ImportStage} from '../../src/lib/import-job-types';

export const ownerA={sessionId:'00000000-0000-4000-8000-000000000007',userId:7,factionId:55523};
export const ownerB={sessionId:'00000000-0000-4000-8000-000000000008',userId:8,factionId:53765};
export async function seedImportSessions(pool:Pool){
 const now=Date.now();
 for(const owner of [ownerA,ownerB])await pool.query(`INSERT INTO sessions
  (id,token_hash,authority,credential,created_at,expires_at,last_seen_at,verified_at)
  VALUES($1,$2,$3,$4,$5,$6,$5,$5)`,[owner.sessionId,`synthetic-token-${owner.userId}`,
  {...{id:owner.userId,factionId:owner.factionId},name:'Fixture',position:'Commander'},'synthetic-credential-version',now,now+3600000]);
}
/** Direct store tests isolate persistence; encrypted accessor races have their own real-session fixture. */
export class FixtureImportJobStore extends ImportJobStore{
 constructor(private readonly fixturePool:Pool){super(fixturePool);}
 override async commitPage(id:string,token:string,stage:ImportStage,rows:Record<string,any>[],next:number|null,fence?:ImportSessionFence){
  const row=(await this.fixturePool.query('SELECT session_id,user_id,faction_id FROM import_jobs WHERE id=$1',[id])).rows[0];
  return super.commitPage(id,token,stage,rows,next,fence??await this.getSessionFence({sessionId:row.session_id,userId:Number(row.user_id),factionId:Number(row.faction_id)}));
 }
}
