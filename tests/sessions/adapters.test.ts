import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NODE_ENV='development';process.env.DATABASE_URL='postgresql://dummy:dummy@127.0.0.1:1/disposable';process.env.JWT_SECRET='synthetic-signing-credential-for-sessions-only';process.env.TORN_LIMIT_MODE='single-instance';
const {installUnitSessionFixture}=await import('../helpers/session-fixture');
await installUnitSessionFixture();
const {sessionService}=await import('../../src/lib/sessions');
const {signJwt}=await import('../../src/lib/jwt');
const {registerTornKeyOwner}=await import('../../src/lib/torn-api');
const proxy=await import('../../src/pages/api/torn/[...path]');
const times=await import('../../src/pages/api/war/get-war-times');
const payouts=await import('../../src/pages/api/war/payouts');
const auth={id:123,name:'Fixture',factionId:55523,position:'Leader'};
const sid='4d15de23-0bd4-4a4d-981c-71f2ba45d2f2',jti='a'.repeat(43);
async function request(path:string,method='GET',body?:unknown){return new Request(`https://app.test${path}`,{method,headers:{cookie:`rosharan_jwt=${await signJwt({...auth,sid,jti})}`,'X-Torn-ApiKey':'injected-attacker-key'},...(body?{body:JSON.stringify(body)}:{})});}
test('roster and war lookup resolve encrypted session credential and never trust header injection', async t=>{
  t.mock.method(sessionService,'resolve',async()=>({id:sid,auth,key:'synthetic-session-key'}));registerTornKeyOwner('synthetic-session-key',123);
  t.mock.method(globalThis,'fetch',async(input:any)=>{const url=new URL(String(input));assert.equal(url.searchParams.get('key'),'synthetic-session-key');return Response.json(url.pathname.endsWith('/members')?{members:[]}:{rankedwarreport:{start:1,end:2,winner:55523}});});
  assert.equal((await proxy.GET({params:{path:'faction/55523/members'},clientAddress:'127.0.0.61',request:await request('/api/torn/faction/55523/members')} as any)).status,200);
  const response=await times.GET({request:await request('/api/war/get-war-times?warId=123')} as any);assert.equal(response.status,200);assert.deepEqual(await response.json(),{start:1,end:2,warResult:'victory'});
});
test('payout mutations force membership refresh and reject demoted leadership before DB',async t=>{
  const fresh:boolean[]=[];
  t.mock.method(sessionService,'resolve',async(_id:string,_jti:string,force:boolean)=>{fresh.push(force);return{id:sid,auth:{...auth,position:'Member'},key:'synthetic-session-key'};});
  const response=await payouts.POST({request:await request('/api/war/payouts','POST',{name:'report'})} as any);
  assert.equal(response.status,403);assert.deepEqual(fresh,[true]);
});
