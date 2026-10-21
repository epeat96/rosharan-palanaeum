import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NODE_ENV='development';process.env.JWT_SECRET='synthetic-signing-credential-for-sessions-only';process.env.TORN_LIMIT_MODE='single-instance';
process.env.DATABASE_URL='postgresql://fixture:fixture@127.0.0.1:1/disposable';
const {installUnitSessionFixture}=await import('../helpers/session-fixture');
await installUnitSessionFixture();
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

test('login bounds actual streamed bytes and maps malformed/aborted input before upstream or session writes',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw new Error('Must not reach Torn');});
  t.mock.method(sessionService,'create',async()=>{throw new Error('Must not persist');});
  const oversized=new ReadableStream<Uint8Array>({start(controller){controller.enqueue(new TextEncoder().encode('x'.repeat(4097)));controller.close();}});
  const aborted=new AbortController();aborted.abort();
  const fixtures:[Request,number][]=[
    [new Request('http://localhost/api/auth/login',{method:'POST',body:'{' }),400],
    [new Request('http://localhost/api/auth/login',{method:'POST',headers:{'Content-Length':'1'},body:oversized,duplex:'half'} as RequestInit),413],
    [new Request('http://localhost/api/auth/login',{method:'POST',body:'{}',signal:aborted.signal}),499],
  ];
  for(const [request,status]of fixtures){const response=await POST({request,clientAddress:'127.0.0.63'}as any);assert.equal(response.status,status);}
});

test('replacing a credential revokes the old cookie session before creating and setting the new one',async t=>{
  const {signJwt}=await import('../../src/lib/jwt');const order:string[]=[];
  t.mock.method(globalThis,'fetch',async()=>Response.json({profile:{id:123,name:'Fixture'},faction:{id:55523,name:'Alliance',position:'Member'}}));
  t.mock.method(sessionService,'revoke',async()=>{order.push('revoke');});
  t.mock.method(sessionService,'create',async()=>{order.push('create');return{id:'4d15de23-0bd4-4a4d-981c-71f2ba45d2f2',tokenId:'b'.repeat(43),expiresAt:Date.now()+604800000};});
  const cookie=await signJwt({id:123,name:'Fixture',factionId:55523,position:'Leader',sid:'4d15de23-0bd4-4a4d-981c-71f2ba45d2f2',jti:'a'.repeat(43)});
  const response=await POST({request:new Request('http://localhost/api/auth/login',{method:'POST',headers:{cookie:`rosharan_jwt=${cookie}`},body:JSON.stringify({apiKey:'synthetic-replacement-key'})}),clientAddress:'127.0.0.64',cookies:{set(){order.push('cookie');}}}as any);
  assert.equal(response.status,200);assert.deepEqual(order,['revoke','create','cookie']);
});
