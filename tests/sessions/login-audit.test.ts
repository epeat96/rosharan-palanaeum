import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NODE_ENV='development';process.env.JWT_SECRET='synthetic-signing-credential-for-sessions-only';process.env.TORN_LIMIT_MODE='single-instance';
const {POST}=await import('../../src/pages/api/auth/login');
const {sessionService}=await import('../../src/lib/sessions');
test('actual login success, denied and failure events are correlated and exclude credential/token/name',async t=>{
  const lines:string[]=[];t.mock.method(process.stderr,'write',((line:string)=>{lines.push(String(line));return true;})as any);
  t.mock.method(sessionService,'create',async()=>({id:'4d15de23-0bd4-4a4d-981c-71f2ba45d2f2',tokenId:'a'.repeat(43),expiresAt:Date.now()+604800000}));
  let fixture:unknown={profile:{id:123,name:'PrivateFixtureName'},faction:{id:55523,name:'Faction name',position:'Leader'}};
  let status=200;t.mock.method(globalThis,'fetch',async()=>Response.json(fixture,{status}));
  for(const outcome of ['success','denied','failure']){
    if(outcome==='denied')fixture={error:{code:2,error:'RAW_CREDENTIAL_MUST_NOT_ESCAPE'}};
    if(outcome==='failure')status=503;
    const response=await POST({request:new Request('http://localhost/api/auth/login',{method:'POST',body:JSON.stringify({apiKey:`synthetic-login-${outcome}`})}),clientAddress:'127.0.0.62',cookies:{set(){}}}as any);
    const event=JSON.parse(lines.at(-1)!);assert.equal(event.action,'login');assert.equal(event.outcome,outcome);assert.equal(event.requestId,response.headers.get('X-Request-Id'));
  }
  assert.doesNotMatch(lines.join(''),/synthetic-login|RAW_CREDENTIAL|PrivateFixtureName|rosharan_jwt|aaaaaaaaaaaa/);
});
