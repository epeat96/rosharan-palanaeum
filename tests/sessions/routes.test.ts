import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NODE_ENV = 'development';
process.env.DATABASE_URL = 'postgresql://dummy:dummy@127.0.0.1:1/disposable';
process.env.JWT_SECRET = 'synthetic-signing-credential-for-sessions-only';
const { sessionService } = await import('../../src/lib/sessions');
const { signJwt } = await import('../../src/lib/jwt');
const { getUserAuth, getRequestTornKey, requireFreshUserAuth } = await import('../../src/lib/auth');
const logout = await import('../../src/pages/api/auth/logout');
const me = await import('../../src/pages/api/users/me');
const auth = { id: 123, name: 'Archivist', factionId: 55523, position: 'Leader' };
const sid = '4d15de23-0bd4-4a4d-981c-71f2ba45d2f2', jti = 'a'.repeat(43);
async function request(payload = {}) {
  return new Request('https://app.test/api/users/me', { headers: { Cookie: `rosharan_jwt=${await signJwt({ ...auth, sid, jti, ...payload })}`, 'X-Torn-ApiKey': 'attacker-key' } });
}
test('auth resolves DB authority, fresh helper revalidates, and injected legacy key is ignored', async t => {
  const fresh: boolean[] = [];
  t.mock.method(sessionService, 'resolve', async (_id:string, _tokenId:string, force:boolean) => { fresh.push(force); return { id:sid, auth: { ...auth, position:'Member' }, key:'server-held-key' }; });
  assert.equal((await getUserAuth(await request()))?.position, 'Member');
  assert.equal(await getRequestTornKey(await request()), 'server-held-key');
  assert.equal((await requireFreshUserAuth(await request()))?.position, 'Member');
  assert.deepEqual(fresh, [false,false,true]);
});
test('JWT without DB session, wrong scope, legacy token and copied revoked token cannot authenticate', async t => {
  t.mock.method(sessionService,'resolve',async () => null);
  assert.equal(await getUserAuth(await request()), null);
  assert.equal(await getUserAuth(await request({ sid: undefined, jti: undefined })), null);
  t.mock.method(sessionService,'resolve',async () => ({ id:sid,auth:{...auth,id:999},key:'secret' }));
  assert.equal(await getRequestTornKey(await request()), null);
});
test('current-session response supplies verified identity/capabilities without raw credential', async t => {
  t.mock.method(sessionService,'resolve',async () => ({id:sid,auth,key:'hidden-key'}));
  const response = await me.GET({request:await request()} as any);
  assert.equal(response.status,200);
  const body = await response.json();
  assert.equal(body.name,'Archivist'); assert.equal(body.factionId,55523); assert.equal(body.hasCredential,true);
  assert.equal(body.can_manage_permissions,true); assert.doesNotMatch(JSON.stringify(body),/hidden-key/);
});
test('logout waits for revocation before clearing cookie and failure reports active session uncertainty', async t => {
  let deleted = false;
  t.mock.method(sessionService,'revoke', async () => { throw new Error('secret database failure'); });
  const response = await logout.POST({request:await request(), cookies:{delete(){deleted=true;}}} as any);
  assert.equal(response.status,503); assert.equal(deleted,false);
  assert.doesNotMatch(await response.text(),/secret/);
});
test('successful logout revokes the current bearer token before cookie deletion', async t => {
  const order: string[] = [];
  t.mock.method(sessionService,'revoke', async (id:string, tokenId:string) => { assert.equal(id,sid);assert.equal(tokenId,jti);order.push('revoke'); });
  const response = await logout.POST({request:await request(),cookies:{delete(){order.push('delete');}}} as any);
  assert.equal(response.status,200); assert.deepEqual(order,['revoke','delete']);
});

test('auth outcomes are correlated and emit no credential values on logout', async t => {
  const lines: string[] = [];
  t.mock.method(process.stderr,'write',((line:string)=>{lines.push(String(line));return true;}) as any);
  t.mock.method(sessionService,'revoke',async()=>{});
  const response = await logout.POST({request:await request(),cookies:{delete(){}}} as any);
  const events = lines.map(line=>JSON.parse(line)).filter(e=>e.event==='auth');
  assert.equal(events[0]?.action,'logout'); assert.equal(events[0]?.outcome,'success');
  assert.equal(events[0]?.requestId,response.headers.get('X-Request-Id'));
  assert.doesNotMatch(lines.join(''),/attacker-key|rosharan_jwt/);
});
