import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import pg from 'pg';
const root=fileURLToPath(new URL('./fixture/',import.meta.url));
const cli=fileURLToPath(new URL('../../node_modules/astro/bin/astro.mjs',import.meta.url));
const database='postgresql://postgres:sessions_fixture_password_2026@127.0.0.1:5461/sessions_fixture';
const pool=new pg.Pool({connectionString:database});
await pool.query('DROP TABLE IF EXISTS sessions');
await pool.query(readFileSync(new URL('../../drizzle/pending/sessions.sql',import.meta.url),'utf8'));
await pool.query('CREATE TABLE IF NOT EXISTS users(id bigint PRIMARY KEY,faction_id bigint,name text,can_edit_guides boolean DEFAULT false)');
const browser=await chromium.launch({headless:true});
try {
for(const base of ['/','/library','/library/']) {
  const prefix=base.replace(/\/$/,'');const origin='http://127.0.0.1:4601';
  const env={...process.env,NODE_ENV:'development',BASE_PATH:base,DATABASE_URL:database,JWT_SECRET:'synthetic-browser-signing-key-sessions-only',TORN_LIMIT_MODE:'single-instance'};
  const astro=(...args)=>execFileSync(process.execPath,[cli,'dev',...args],{cwd:root,env,encoding:'utf8',timeout:30000});
  try {
    astro('--background','--host','127.0.0.1','--port','4601');
    if(base==='/') {
      const delayed=await browser.newContext();const delayedPage=await delayed.newPage();
      let release;
      const barrier=new Promise(resolve=>{release=resolve;});
      await delayedPage.route('**/*AuthGate.tsx*',async route=>{await barrier;await route.continue();});
      try {
        await delayedPage.goto(origin+'/login',{waitUntil:'commit'});
        await delayedPage.getByLabel('Torn API key',{exact:true}).waitFor();
        assert.equal(await delayedPage.getByLabel('Torn API key',{exact:true}).isDisabled(),true,'credential input must not accept lost pre-hydration typing');
      } finally {release();await delayed.close();}
    }
    const context=await browser.newContext({viewport:{width:320,height:780}});
    await context.addInitScript(()=>{
      for(const name of ['localStorage','sessionStorage'])Object.defineProperty(window,name,{get(){throw new DOMException('Storage blocked','SecurityError');}});
    });
    const page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.stack??error.message));
    const sent=[];page.on('request',request=>{if(request.url().includes('/api/'))sent.push(request);});
    const deep=`${prefix}/guides/deep?name=Named%20War&tab=details`;
    await page.goto(origin+deep);await page.getByRole('button',{name:'Verify & Enter'}).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('returnTo'),deep);
    assert.equal(await page.getByRole('main').count(),1);assert.equal(await page.getByRole('heading',{level:1}).count(),1);assert.equal(await page.getByRole('dialog').count(),0);
    assert.ok((await page.getByLabel('Torn API key',{exact:true}).boundingBox()).height>=44);
    assert.equal(await page.getByText('Private deep link',{exact:true}).count(),0);
    await page.getByLabel('Torn API key',{exact:true}).fill('invalid-fixture');await page.getByRole('button',{name:'Verify & Enter'}).click();
    await page.getByRole('alert').waitFor();assert.equal(new URL(page.url()).searchParams.get('returnTo'),deep);
    await page.getByLabel('Torn API key',{exact:true}).fill('0123456789abcdef');await page.getByRole('button',{name:'Verify & Enter'}).click();
    await page.waitForURL(origin+deep);await page.getByText('Fixture Archivist',{exact:true}).waitFor();await page.getByRole('link',{name:'Add New Guide'}).waitFor();
    assert.ok((await page.getByLabel('Replace Torn API key').boundingBox()).height>=44);
    const cookie=(await context.cookies()).find(cookie=>cookie.name==='rosharan_jwt');assert.ok(cookie?.httpOnly);assert.ok(!cookie.value.includes('0123456789abcdef'));
    const payload=JSON.parse(Buffer.from(cookie.value.split('.')[1],'base64url'));assert.equal(payload.iss,'rosharan-palanaeum');assert.equal(payload.apiKey,undefined);
    const second=await context.newPage();await second.goto(origin+deep);await second.getByText('Fixture Archivist',{exact:true}).waitFor();
    await page.getByLabel('Unsaved work').fill('Keep this unsaved draft');
    await page.getByRole('button',{name:'Simulate forbidden action'}).click();await page.getByRole('link',{name:'Verify session'}).waitFor();
    assert.equal(await page.getByRole('link',{name:'Add New Guide'}).count(),0);assert.equal(await page.getByLabel('Unsaved work').inputValue(),'Keep this unsaved draft');
    await page.reload();await page.getByText('Fixture Archivist',{exact:true}).waitFor();
    await page.route('**/api/auth/logout',route=>route.fulfill({status:503,contentType:'application/json',body:'{"error":"offline fixture"}'}));
    await page.getByRole('button',{name:'Leave',exact:true}).click();await page.getByRole('alert').filter({hasText:'server session may still be active'}).waitFor();assert.ok(page.url().includes('/guides/deep'));
    await page.unroute('**/api/auth/logout');await page.getByRole('button',{name:'Retry sign-out'}).click();await page.waitForURL(origin+prefix+'/login');
    await second.getByRole('link',{name:'Verify session'}).waitFor();assert.equal(await second.getByRole('link',{name:'Add New Guide'}).count(),0);
    assert.equal((await fetch(origin+prefix+'/api/users/me',{headers:{cookie:`rosharan_jwt=${cookie.value}`}})).status,401);
    await page.getByLabel('Torn API key',{exact:true}).fill('fedcba9876543210');await page.getByRole('button',{name:'Verify & Enter'}).click();await page.waitForURL(origin+prefix+'/');await page.getByText('Second Archivist',{exact:true}).waitFor();
    await second.getByText('Second Archivist',{exact:true}).waitFor();
    const demote=await context.request.post(origin+prefix+'/api/fixture-state',{data:{position:'Member'}});assert.ok(demote.ok());
    await pool.query('UPDATE sessions SET verified_at=$1 WHERE revoked_at IS NULL',[Date.now()-300001]);
    const me=await context.request.get(origin+prefix+'/api/users/me');assert.equal(me.status(),200);assert.equal((await me.json()).can_manage_permissions,false);
    await context.request.post(origin+prefix+'/api/fixture-state',{data:{outage:true}});await pool.query('UPDATE sessions SET verified_at=$1 WHERE revoked_at IS NULL',[Date.now()-300001]);
    assert.equal((await context.request.get(origin+prefix+'/api/users/me')).status(),401);
    assert.equal(sent.some(request=>request.headers()['x-torn-apikey']),false);assert.deepEqual(errors,[]);
    await context.request.post(origin+prefix+'/api/fixture-state',{data:{position:'Leader',outage:false}});
    await context.close();
    const normal=await browser.newContext();await normal.addInitScript(()=>Object.defineProperty(window,'BroadcastChannel',{value:undefined}));const normalPage=await normal.newPage();
    await normalPage.goto(origin+prefix+'/login');
    await normalPage.evaluate(()=>{localStorage.setItem('rosharan_torn_api_key','OLD_PERSISTED_KEY');localStorage.setItem('rosharan_auth_verified','true');});
    await normalPage.getByLabel('Torn API key',{exact:true}).fill('0123456789abcdef');await normalPage.getByRole('button',{name:'Verify & Enter'}).click();await normalPage.waitForURL(origin+prefix+'/');await normalPage.getByText('Fixture Archivist',{exact:true}).waitFor();
    assert.equal(await normalPage.evaluate(()=>localStorage.getItem('rosharan_torn_api_key')),null);
    const fallbackTab=await normal.newPage();await fallbackTab.goto(origin+deep);await fallbackTab.getByText('Fixture Archivist',{exact:true}).waitFor();
    await normalPage.evaluate(()=>{localStorage.setItem('rosharan_torn_api_key','OLD_PERSISTED_KEY');localStorage.setItem('rosharan-guide-draft:v1:fixture','private-draft');});
    await normalPage.route('**/api/auth/logout',route=>route.abort('failed'));
    await normalPage.getByRole('button',{name:'Leave',exact:true}).click();await normalPage.getByRole('alert').waitFor();
    assert.equal(await normalPage.evaluate(()=>localStorage.getItem('rosharan_torn_api_key')),null);
    assert.equal(await normalPage.evaluate(()=>localStorage.getItem('rosharan-guide-draft:v1:fixture')),null);
    assert.equal((await normal.request.get(origin+prefix+'/api/users/me')).status(),200);
    await normalPage.unroute('**/api/auth/logout');await normalPage.getByRole('button',{name:'Retry sign-out'}).click();await normalPage.waitForURL(origin+prefix+'/login');await fallbackTab.getByRole('link',{name:'Verify session'}).waitFor();await normal.close();
    console.log(`PASS base=${base}: standalone320px login/retry/deep-link; real encrypted PG session; blocked storage; 403 preserves work; failed logout truth; cross-tab logout/account switch; replay401; bounded demotion/outage; cookie-only calls`);
  } finally {try{astro('stop');}catch(error){console.error('Fixture server stop failed');throw error;}}
}
} finally {await browser.close();await pool.end();}
