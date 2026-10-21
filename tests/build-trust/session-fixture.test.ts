import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NODE_ENV='development';
process.env.JWT_SECRET='build-trust-only-synthetic-signing-fixture';
test('shared unit fixture exercises encrypted session authority and copied-token revocation',async()=>{
 const {unitSessionToken}=await import('../helpers/session-fixture');
 const {getUserAuth,getRequestTornKey}=await import('../../src/lib/auth');
 const {sessionService}=await import('../../src/lib/sessions');
 const {verifyJwt,signJwt}=await import('../../src/lib/jwt');
 const auth={id:123,name:'Synthetic',factionId:55523,position:'Member'};
 const token=await unitSessionToken(auth,'synthetic-key');
 const request=()=>new Request('https://fixture.invalid',{headers:{cookie:`rosharan_jwt=${token}`}});
 assert.deepEqual(await getUserAuth(request()),auth);assert.equal(await getRequestTornKey(request()),'synthetic-key');
 const claims=await verifyJwt(token);assert.ok(claims);
 await sessionService.revoke(claims.sid,claims.jti);assert.equal(await getUserAuth(request()),null);
 const bare=await signJwt(auth);assert.equal(await getUserAuth(new Request('https://fixture.invalid',{headers:{cookie:`rosharan_jwt=${bare}`}})),null);
});
