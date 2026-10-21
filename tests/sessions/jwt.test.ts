import test from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT, decodeJwt } from 'jose';
process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = 'synthetic-signing-credential-for-sessions-only';
const { signJwt, verifyJwt } = await import('../../src/lib/jwt');
const auth = { id: 123, name: 'Archivist', factionId: 55523, position: 'Leader' };
const sid = '4d15de23-0bd4-4a4d-981c-71f2ba45d2f2', jti = 'a'.repeat(43);
test('new JWTs have issuer/audience/typed session claims and exclude unknown raw fields', async () => {
  const token = await signJwt({ ...auth, sid, jti, apiKey: 'NEVER_COPY_RAW_KEY' });
  const claims = decodeJwt(token);
  assert.equal(claims.iss, 'rosharan-palanaeum'); assert.equal(claims.aud, 'rosharan-web');
  assert.equal(claims.exp! - claims.iat!, 604800);
  assert.equal(claims.apiKey, undefined);
  assert.equal((await verifyJwt(token))?.sid, sid);
});
test('otherwise valid signed unexpired tokens reject each malformed claim independently', async () => {
  const now=Math.floor(Date.now()/1000);
  const claims={...auth,sid,jti,iss:'rosharan-palanaeum',aud:'rosharan-web',iat:now,exp:now+3600};
  const key=new TextEncoder().encode(process.env.JWT_SECRET);
  async function signed(overrides:Record<string,unknown>={},alg='HS256') {
    return new SignJWT({...claims,...overrides}).setProtectedHeader({alg}).sign(key);
  }
  assert.ok(await verifyJwt(await signed()),'control token must authenticate its claims');
  for(const override of [
    {id:'123'},{id:0},{id:1.5},{name:123},{name:''},{factionId:'55523'},{factionId:999},
    {position:1},{position:''},{sid:123},{sid:'not-a-uuid'},{jti:123},{jti:'short'},
    {iss:4},{iss:'other-app'},{aud:4},{aud:'other-app'},
    {iat:'now'},{exp:'later'},{iat:now+20},{exp:now-1},{exp:now+604801},
  ]) assert.equal(await verifyJwt(await signed(override)),null,JSON.stringify(override));
  assert.equal(await verifyJwt(await signed({},'HS384')),null,'foreign signing algorithm');
  assert.equal(await verifyJwt(await signed({sid:undefined,jti:undefined})),null,'legacy without server session claims');
});
