import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
process.env.NODE_ENV='development';process.env.JWT_SECRET='synthetic-signing-credential-for-sessions-only';process.env.TORN_LIMIT_MODE='single-instance';
process.env.DATABASE_URL='postgresql://fixture:fixture@127.0.0.1:1/disposable';
const {installUnitSessionFixture}=await import('../helpers/session-fixture');
await installUnitSessionFixture();
const {AstroCookies}=await import(new URL('../../node_modules/astro/dist/core/cookies/index.js',import.meta.url).href);
const {sessionService}=await import('../../src/lib/sessions');
const {signJwt}=await import('../../src/lib/jwt');
const logout=await import('../../src/pages/api/auth/logout');
const login=await import('../../src/pages/api/auth/login');
const me=await import('../../src/pages/api/users/me');
const a={id:123,name:'First Archivist',factionId:55523,position:'Leader'};
const b={...a,id:456,name:'Second Archivist'};
const sidA='4d15de23-0bd4-4a4d-981c-71f2ba45d2f2',sidB='4d15de23-0bd4-4a4d-981c-71f2ba45d2f3';
function deferred() {let resolve!:()=>void;const promise=new Promise<void>(yes=>{resolve=yes;});return{promise,resolve};}

// Match the repository's opt-in browser-test convention: the default Node CI
// job does not install Chromium. This fixture requires no server or database.
test('real browser preserves a newer login cookie when an older logout response arrives last',{skip:process.env.SESSION_COOKIE_BROWSER!=='1',timeout:15000},async t=>{
  const entered=deferred(),release=deferred();let first=true,fail=false;
  const rows=new Map([[sidA,{id:sidA,auth:a,key:'synthetic-key-a',tokenId:'a'.repeat(43)}]]);
  t.mock.method(sessionService,'revoke',async(id:string)=>{
    if(fail)throw new Error('synthetic persistence outage');
    rows.delete(id);
    if(first){first=false;entered.resolve();await release.promise;}
  });
  t.mock.method(sessionService,'create',async()=>{
    rows.set(sidB,{id:sidB,auth:b,key:'synthetic-key-b',tokenId:'b'.repeat(43)});
    return{id:sidB,tokenId:'b'.repeat(43),expiresAt:Date.now()+604800000};
  });
  t.mock.method(sessionService,'resolve',async(id:string,jti:string)=>{const row=rows.get(id);return row?.tokenId===jti?row:null;});
  t.mock.method(globalThis,'fetch',async()=>Response.json({profile:{id:b.id,name:b.name},faction:{id:b.factionId,name:'Fixture',position:b.position}}));
  const tokenA=await signJwt({...a,sid:sidA,jti:'a'.repeat(43)});
  const browser=await chromium.launch({headless:true});
  try {
    const context=await browser.newContext({serviceWorkers:'block'});
    await context.addCookies([{name:'rosharan_jwt',value:tokenA,url:'https://sessions.test',httpOnly:true,sameSite:'Lax'}]);
    const outgoingLogoutCookies:string[][]=[];
    // Every URL is fulfilled in-process. No HTTP server, database, external
    // network or Torn service is used; Chromium applies actual response cookies.
    await context.route('**/*',async route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==='/fixture')return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Session cookie ordering</title>'});
      if(!['/api/auth/login','/api/auth/logout','/api/users/me'].includes(path))return route.abort();
      const request=new Request(route.request().url(),{method:route.request().method(),headers:await route.request().allHeaders(),...(route.request().postData()?{body:route.request().postData()!}:{})});
      const cookies=new AstroCookies(request,{warn(){}});
      const ctx={request,cookies,clientAddress:'127.0.0.65'} as any;
      const response=await (path.endsWith('/login')?login.POST(ctx):path.endsWith('/logout')?logout.POST(ctx):me.GET(ctx));
      const serialized=[...cookies.headers()];
      if(path.endsWith('/logout'))outgoingLogoutCookies.push(serialized);
      const headers=Object.fromEntries(response.headers);
      if(serialized.length)headers['set-cookie']=serialized.join('\n');
      await route.fulfill({status:response.status,headers,body:await response.text()});
    });
    const oldTab=await context.newPage(),newTab=await context.newPage();
    await oldTab.goto('https://sessions.test/fixture');await newTab.goto('https://sessions.test/fixture');
    const exiting=oldTab.evaluate(()=>fetch('/api/auth/logout',{method:'POST'}).then(r=>r.status));
    await entered.promise;
    assert.equal(await newTab.evaluate(()=>fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({apiKey:'synthetic-cookie-order-key'})}).then(r=>r.status)),200);
    const newCookie=(await context.cookies()).find(c=>c.name==='rosharan_jwt');assert.ok(newCookie);assert.notEqual(newCookie.value,tokenA);
    release.resolve();assert.equal(await exiting,200);
    assert.equal((await context.cookies()).some(c=>c.name==='rosharan_jwt' && c.value===newCookie.value),true,'older logout must preserve the newer cookie');
    assert.equal(await newTab.evaluate(()=>fetch('/api/users/me').then(r=>r.json()).then(u=>u.id)),456);
    assert.equal((await me.GET({request:new Request('https://sessions.test/api/users/me',{headers:{cookie:`rosharan_jwt=${tokenA}`}})} as any)).status,401);
    assert.equal(rows.has(sidA),false);
    fail=true;
    assert.equal(await newTab.evaluate(()=>fetch('/api/auth/logout',{method:'POST'}).then(r=>r.status)),503);
    assert.equal(await newTab.evaluate(()=>fetch('/api/users/me').then(r=>r.status)),200);
    fail=false;
    assert.equal(await newTab.evaluate(()=>fetch('/api/auth/logout',{method:'POST'}).then(r=>r.status)),200);
    assert.equal(await newTab.evaluate(()=>fetch('/api/users/me').then(r=>r.status)),401);
    assert.equal(rows.has(sidB),false);
    assert.deepEqual(outgoingLogoutCookies,[[],[],[]]);
  }finally{release.resolve();await browser.close();}
});
