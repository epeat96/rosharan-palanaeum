// Test-only adapter: real credential cipher, session service and JWT verification;
// replace only persistence/upstream authority with explicitly synthetic fixtures.
import { mock } from 'node:test';
import { randomBytes, randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { UserAuth } from '../../src/lib/permissions';
let installed: Promise<any> | undefined;
async function memorySessions() {
 if(!installed) installed=(async()=>{
  const { createSessionService }=await import('../../src/lib/session-service');
  const { createCredentialCipher }=await import('../../src/lib/session-credentials');
  const { sessionService }=await import('../../src/lib/sessions');
  // Unit route tests isolate the shared persistence boundary. Separate real PG
  // suites exercise cross-process budgets and production worker/session paths.
  const {SharedTornBudget}=await import('../../src/lib/shared-torn-budget');
  for(const name of ['reserve','register','noteResponse','forget'] as const)mock.method(SharedTornBudget.prototype,name,async()=>{});
  const rows=new Map<string,any>(); const authority=new Map<string,UserAuth>();
  const service=createSessionService({cipher:createCredentialCipher([randomBytes(32)]),validate:async key=>authority.get(key)??null,repository:{
   async insert(row){rows.set(row.id,structuredClone(row));},
   async get(id){const row=rows.get(id);return row?structuredClone(row):null;},
   async beginRefresh(id,now){const row=rows.get(id);if(!row || row.revokedAt!==null || row.expiresAt<=now || row.lastSeenAt+43200000<=now)return null;row.refreshVersion++;return structuredClone(row);},
   async updateLive(id,patch,now,refreshVersion){const row=rows.get(id);if(!row || row.revokedAt!==null || row.expiresAt<=now || row.lastSeenAt+43200000<=now || (refreshVersion!==undefined && row.refreshVersion!==refreshVersion))return null;Object.assign(row,patch);return structuredClone(row);},
   async revoke(id,at){const row=rows.get(id);if(row)Object.assign(row,{revokedAt:at,credential:null});},
  }});
  mock.method(sessionService,'create',async(auth:UserAuth,key:string)=>{authority.set(key,auth);return service.create(auth,key);});
  for(const name of ['resolve','revoke','credential'] as const)mock.method(sessionService,name,service[name]);
  return {service,rows,authority};
 })();
 return installed;
}
export async function installUnitSessionFixture(){await memorySessions();}
export async function unitSessionToken(identity: UserAuth, key = randomBytes(16).toString('hex')) {
 const {signJwt}=await import('../../src/lib/jwt');
 const {isFamilyMember}=await import('../../src/lib/permissions');
 const payload={...identity};
 if(!isFamilyMember(identity))return signJwt({...payload,sid:randomUUID(),jti:randomBytes(32).toString('base64url')});
 const fixture=await memorySessions();fixture.authority.set(key,identity);
 const row=await fixture.service.create(identity,key);
 return signJwt({...identity,sid:row.id,jti:row.tokenId});
}
/** Real Postgres persistence for spawned production servers; caller guards URL. */
export async function databaseSessionToken(pool: pg.Pool, identity: UserAuth, encryptionKey: string, signingSecret: string) {
 const { createSessionService }=await import('../../src/lib/session-service');
 const { createCredentialCipher }=await import('../../src/lib/session-credentials');
 const { postgresSessionRepository }=await import('../../src/lib/session-repository');
 const { SignJWT }=await import('jose');
 const service=createSessionService({repository:postgresSessionRepository(pool),cipher:createCredentialCipher([Buffer.from(encryptionKey,'base64')]),validate:async()=>{throw new Error('Browser fixture must not contact upstream');}});
 const key=randomBytes(16).toString('hex');
 const row=await service.create(identity,key);
 const token=await new SignJWT({...identity,sid:row.id,jti:row.tokenId}).setProtectedHeader({alg:'HS256',typ:'JWT'}).setIssuer('rosharan-palanaeum').setAudience('rosharan-web').setIssuedAt().setExpirationTime('5m').sign(new TextEncoder().encode(signingSecret));
 return {token,id:row.id,key,revoke:()=>pool.query('DELETE FROM sessions WHERE id=$1',[row.id])};
}
