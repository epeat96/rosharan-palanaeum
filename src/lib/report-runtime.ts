import { createHmac } from 'node:crypto';
import { jwtSecret } from '../../scripts/deployment-config.mjs';
import { db, getPool } from './db';
import { attacks, revives } from './schema';
import { asc } from 'drizzle-orm';
import { scopedAttacks, scopedRevives } from './permissions';
import { ReportStore } from './report-store';
import { buildLiveSnapshot, type LiveRange } from './report-live';
import { fetchTornApi } from './torn-api';
import { verifyImportCredential } from './import-credential';
import type { UserAuth } from './permissions';
export const reportStore = new ReportStore(getPool());
// Domain-separated key prevents snapshot tokens from being session credentials.
export const snapshotSecret = createHmac('sha256',jwtSecret(process.env,process.env.NODE_ENV !== 'development' && import.meta.env?.DEV !== true)).update('war-report-snapshot-v1').digest();
export function liveSnapshot(auth:UserAuth,key:string|null,range:LiveRange) {
 return buildLiveSnapshot(auth,key,range,{fetchApi:fetchTornApi,verifyCredential:verifyImportCredential,now:()=>Math.floor(Date.now()/1000),readEvents:async(factionId,from,to)=>{
   const [attackRows,reviveRows]=await Promise.all([
     db.select().from(attacks).where(scopedAttacks(factionId,from,to)).orderBy(asc(attacks.started),asc(attacks.id)).limit(100001),
     db.select().from(revives).where(scopedRevives(factionId,from,to)).orderBy(asc(revives.timestamp),asc(revives.id)).limit(100001),
   ]);return {attacks:attackRows,revives:reviveRows};
 }});
}

import { getUserAuth, requireFreshUserAuth, getRequestTornKey, authRequestId } from './auth';
import { createReportHandlers } from './report-handler';
export const reportHandlers=createReportHandlers({auth:getUserAuth,freshAuth:requireFreshUserAuth,key:getRequestTornKey,store:reportStore,secret:snapshotSecret,live:liveSnapshot,requestId:authRequestId});
