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
test('legacy/foreign/wrongly typed/expired tokens cannot establish a session', async () => {
  for (const claims of [auth, { ...auth, sid, jti, id: '123' }, { ...auth, sid: 123, jti }, { ...auth, sid, jti, exp: 1 }]) {
    const token = await new SignJWT(claims).setProtectedHeader({ alg: 'HS256' }).setIssuer('rosharan-palanaeum').setAudience('rosharan-web').setIssuedAt().sign(new TextEncoder().encode(process.env.JWT_SECRET));
    assert.equal(await verifyJwt(token), null);
  }
  for (const [issuer, audience] of [['other-app','rosharan-web'],['rosharan-palanaeum','other-app']]) {
    const token = await new SignJWT({ ...auth, sid, jti }).setProtectedHeader({ alg: 'HS256' }).setIssuer(issuer).setAudience(audience).setIssuedAt().setExpirationTime('1d').sign(new TextEncoder().encode(process.env.JWT_SECRET));
    assert.equal(await verifyJwt(token), null);
  }
});
