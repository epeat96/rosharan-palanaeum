import { seedEffectsOff, dismissEffectsConsent } from '../helpers/effects-consent.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {isolatedDevServer} from '../helpers/isolated-dev-server.mjs';
const enabled=process.env.RUN_SESSION_BROWSER==='1';
test('isolated session browser: hydration, blocked storage, deep links, logout truth and cross-tab authority', {
 skip:enabled?false:'Set RUN_SESSION_BROWSER=1; requires fresh Docker/Postgres and Playwright',timeout:180000,
},async()=>{
const {disposablePostgres}=await import('../db-transactions/disposable-postgres.ts');
const fixture=await disposablePostgres();
const pool=fixture.admin;
const {chromium}=await import('playwright');
let browser;
try {
browser=await chromium.launch({headless:true});
const root=fileURLToPath(new URL('./fixture/',import.meta.url));
for(const base of ['/','/library','/library/']) {
  const prefix=base.replace(/\/$/,'');
  const env={...process.env,NODE_ENV:'development',BASE_PATH:base,DATABASE_URL:fixture.url,JWT_SECRET:randomBytes(32).toString('hex'),SESSION_ENCRYPTION_KEY:randomBytes(32).toString('base64'),SESSION_ENCRYPTION_PREVIOUS_KEYS:'',TORN_LIMIT_MODE:'single-instance'};
  const server=await isolatedDevServer(root,env);const {origin}=server;
  try {
    await server.start();
    if(base==='/') {
      const delayed=await browser.newContext();await seedEffectsOff(delayed,base);await delayed.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());const delayedPage=await delayed.newPage();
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
    // This suite tests live session authority, including demotion. Opt out of
    // the loopback development Leader default without changing application auth.
    await context.addCookies([{name:'rosharan_dev_role',value:'actual',url:origin+prefix+'/',httpOnly:true,sameSite:'Strict'}]);
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await context.addInitScript(()=>{
      for(const name of ['localStorage','sessionStorage'])Object.defineProperty(window,name,{get(){throw new DOMException('Storage blocked','SecurityError');}});
    });
    const page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.stack??error.message));
    const sent=[];page.on('request',request=>{if(request.url().includes('/api/'))sent.push(request);});
    const deep=`${prefix}/guides/deep?name=Named%20War&tab=details`;
    await page.goto(origin+deep);await dismissEffectsConsent(page);await page.getByRole('button',{name:'Verify & Enter'}).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('returnTo'),deep);
    assert.equal(await page.getByRole('main').count(),1);assert.equal(await page.getByRole('heading',{level:1}).count(),1);assert.equal(await page.getByRole('dialog').count(),0);
    assert.ok((await page.getByLabel('Torn API key',{exact:true}).boundingBox()).height>=44);
    assert.equal(await page.getByText('Private deep link',{exact:true}).count(),0);
    await page.getByLabel('Torn API key',{exact:true}).fill('invalid-fixture');await page.getByRole('button',{name:'Verify & Enter'}).click();
    await page.getByRole('alert').waitFor();assert.equal(new URL(page.url()).searchParams.get('returnTo'),deep);
    await page.getByLabel('Torn API key',{exact:true}).fill('0123456789abcdef');await page.getByRole('button',{name:'Verify & Enter'}).click();
    await page.waitForURL(origin+deep);await dismissEffectsConsent(page);await page.getByText('Fixture Archivist',{exact:true}).waitFor();await page.getByRole('link',{name:'Add New Guide'}).waitFor();
    assert.ok((await page.getByLabel('Replace Torn API key').boundingBox()).height>=44);
    const cookie=(await context.cookies()).find(cookie=>cookie.name==='rosharan_jwt');assert.ok(cookie?.httpOnly);assert.ok(!cookie.value.includes('0123456789abcdef'));
    const payload=JSON.parse(Buffer.from(cookie.value.split('.')[1],'base64url'));assert.equal(payload.iss,'rosharan-palanaeum');assert.equal(payload.apiKey,undefined);
    const second=await context.newPage();await second.goto(origin+deep);await dismissEffectsConsent(second);await second.getByText('Fixture Archivist',{exact:true}).waitFor();
    await page.getByLabel('Unsaved work').fill('Keep this unsaved draft');
    await page.getByRole('button',{name:'Simulate forbidden action'}).click();await page.getByRole('link',{name:'Verify session'}).waitFor();
    assert.equal(await page.getByRole('link',{name:'Add New Guide'}).count(),0);assert.equal(await page.getByLabel('Unsaved work').inputValue(),'Keep this unsaved draft');
    await page.reload();await dismissEffectsConsent(page);await page.getByText('Fixture Archivist',{exact:true}).waitFor();
    await page.route('**/api/auth/logout',route=>route.fulfill({status:503,contentType:'application/json',body:'{"error":"offline fixture"}'}));
    await page.getByRole('button',{name:'Leave',exact:true}).click();await page.getByRole('alert').filter({hasText:'server session may still be active'}).waitFor();assert.ok(page.url().includes('/guides/deep'));
    await page.unroute('**/api/auth/logout');await page.getByRole('button',{name:'Retry sign-out'}).click();await page.waitForURL(origin+prefix+'/login');
    await dismissEffectsConsent(page);await second.getByRole('link',{name:'Verify session'}).waitFor();assert.equal(await second.getByRole('link',{name:'Add New Guide'}).count(),0);
    assert.equal((await fetch(origin+prefix+'/api/users/me',{headers:{cookie:`rosharan_jwt=${cookie.value}`}})).status,401);
    await page.getByLabel('Torn API key',{exact:true}).fill('fedcba9876543210');await page.getByRole('button',{name:'Verify & Enter'}).click();await page.waitForURL(origin+prefix+'/');await dismissEffectsConsent(page);await page.getByText('Second Archivist',{exact:true}).waitFor();
    await second.getByText('Second Archivist',{exact:true}).waitFor();
    const demote=await context.request.post(origin+prefix+'/api/fixture-state',{data:{position:'Member'}});assert.ok(demote.ok());
    await pool.query('UPDATE sessions SET verified_at=$1 WHERE revoked_at IS NULL',[Date.now()-300001]);
    const me=await context.request.get(origin+prefix+'/api/users/me');assert.equal(me.status(),200);assert.equal((await me.json()).can_manage_permissions,false);
    const currentCookie=(await context.cookies()).find(cookie=>cookie.name==='rosharan_jwt');assert.ok(currentCookie);
    const sessionId=JSON.parse(Buffer.from(currentCookie.value.split('.')[1],'base64url')).sid;
    const sessionRow=async()=>(await pool.query('SELECT credential,revoked_at,verified_at FROM sessions WHERE id=$1',[sessionId])).rows[0];
    await context.request.post(origin+prefix+'/api/fixture-state',{data:{position:'Member',outage:true}});await pool.query('UPDATE sessions SET verified_at=$1 WHERE id=$2',[Date.now()-300001,sessionId]);
    const beforeOutage=await sessionRow();
    const unavailable=await context.request.get(origin+prefix+'/api/users/me');assert.equal(unavailable.status(),503,'an upstream outage is retryable, not a rejected credential');
    const unavailableBody=await unavailable.json();assert.match(unavailableBody.error,/retry/i);assert.doesNotMatch(unavailableBody.error,/expired|revoked/i);
    assert.equal(unavailableBody.id,undefined,'failed fresh authority must not expose cached identity');assert.equal(unavailableBody.can_manage_permissions,undefined);
    await second.getByRole('button',{name:'Recheck session',exact:true}).click();
    await second.getByLabel('Session probe state').filter({hasText:'unavailable:network'}).waitFor();
    assert.equal(await second.getByRole('link',{name:'Add New Guide'}).count(),0,'outage must fail editing authority closed');
    assert.deepEqual(await sessionRow(),beforeOutage,'retryable failure must preserve the credential without revoking or verifying it');
    await context.request.post(origin+prefix+'/api/fixture-state',{data:{position:'Member',outage:false}});
    const recovered=await context.request.get(origin+prefix+'/api/users/me');assert.equal(recovered.status(),200);
    const recoveredBody=await recovered.json();assert.equal(recoveredBody.id,124);assert.equal(recoveredBody.name,'Second Archivist');assert.equal(recoveredBody.position,'Member');assert.equal(recoveredBody.can_manage_permissions,false);
    assert.equal((await context.cookies()).find(cookie=>cookie.name==='rosharan_jwt')?.value,currentCookie.value,'recovery must use the existing session without signing in again');
    await second.getByRole('button',{name:'Recheck session',exact:true}).click();
    await second.getByLabel('Session probe state').filter({hasText:'authenticated:'}).waitFor();await second.getByText('Second Archivist',{exact:true}).waitFor();
    assert.equal(await second.getByRole('link',{name:'Add New Guide'}).count(),0,'recovery must preserve demotion');
    await context.request.post(origin+prefix+'/api/fixture-state',{data:{position:'Member',invalidKey:true}});
    assert.equal((await context.request.get(origin+prefix+'/api/users/me')).status(),401,'an upstream rejection of the current key must still revoke the session');
    const revoked=await sessionRow();assert.notEqual(revoked.revoked_at,null);assert.equal(revoked.credential,null);
    await second.getByRole('button',{name:'Recheck session',exact:true}).click();await second.getByLabel('Session probe state').filter({hasText:'anonymous:expired'}).waitFor();
    await second.getByRole('link',{name:'Verify session'}).waitFor();
    await context.request.post(origin+prefix+'/api/fixture-state',{data:{position:'Member',invalidKey:false}});
    assert.equal((await context.request.get(origin+prefix+'/api/users/me')).status(),401,'restoring upstream service must not resurrect a revoked session');
    assert.equal(sent.some(request=>request.headers()['x-torn-apikey']),false);assert.deepEqual(errors,[]);
    await context.request.post(origin+prefix+'/api/fixture-state',{data:{position:'Leader',outage:false}});
    await context.close();
    const normal=await browser.newContext();await normal.addCookies([{name:'rosharan_dev_role',value:'actual',url:origin+prefix+'/',httpOnly:true,sameSite:'Strict'}]);await seedEffectsOff(normal,base);await normal.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());await normal.addInitScript(()=>Object.defineProperty(window,'BroadcastChannel',{value:undefined}));const normalPage=await normal.newPage();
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
    console.log(`PASS base=${base}: standalone320px login/retry/deep-link; real encrypted PG session; blocked storage; 403 preserves work; failed logout truth; cross-tab logout/account switch; replay401; demotion; retryable503/recovery; rejected-key401/revocation; cookie-only calls`);
  } finally {await server.close();}
}
} finally {try {await browser?.close();} finally {await fixture.close();}}
});
