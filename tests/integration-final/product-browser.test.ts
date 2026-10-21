import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { chromium, type Page } from 'playwright';
import { disposableDatabaseUrl, disposableRuntimeDatabaseUrl } from '../helpers/dependencies-database';
const enabled=process.env.INTEGRATION_BROWSER==='1';
test('combined production app: encrypted DB login, strict CSP, root/subpath layouts, guides, dashboard, cross-tab and reauth', {skip:!enabled,timeout:180000},async()=>{
  const adminUrl=disposableDatabaseUrl(process.env.CI_TEST_DATABASE_URL);
  assert.equal(new URL(adminUrl).port,'5459');const runtimeUrl=disposableRuntimeDatabaseUrl(adminUrl);
  const base=(process.env.BASE_PATH??'/').replace(/\/$/,'');assert.ok(['','/palanaeum'].includes(base));
  const origin='http://127.0.0.1:4620';const pool=new pg.Pool({connectionString:adminUrl});
  const temporary=await mkdtemp('/tmp/audit2-browser-');const statePath=`${temporary}/state.json`;
  const identities=[{id:710001,name:'Integration Archivist',factionId:55523,position:'Leader',key:randomBytes(16).toString('hex')},
    {id:710002,name:'Integration Vanguard',factionId:53765,position:'Leader',key:randomBytes(16).toString('hex')}];
  await writeFile(statePath,JSON.stringify({identities}));
  const secret=randomBytes(40).toString('hex'),encryption=randomBytes(32).toString('base64');
  const server=spawn(process.execPath,['--import',new URL('./upstream.mjs',import.meta.url).pathname,'scripts/deployment-start.mjs'],{env:{...process.env,NODE_ENV:'production',HOST:'127.0.0.1',PORT:'4620',DATABASE_URL:runtimeUrl,JWT_SECRET:secret,SESSION_ENCRYPTION_KEY:encryption,TORN_LIMIT_MODE:'single-instance',TORN_CLIENT_IP_MODE:'shared',CSP_MODE:'enforce',INTEGRATION_UPSTREAM_STATE:statePath,SERVER_CERT_PATH:'',SERVER_KEY_PATH:'',SECURITY_ALERT_WEBHOOK_URL:'',SECURITY_AUDIT_DIR:''},stdio:['ignore','pipe','pipe']});
  let serverLogs='';for(const stream of [server.stdout,server.stderr])stream?.on('data',data=>{serverLogs=(serverLogs+data).slice(-10000);});
  const browser=await chromium.launch();let currentPage:Page|undefined;
  const evidence='docs/superpowers/progress/integration-evidence';await mkdir(evidence,{recursive:true});
  const errors:string[]=[];const metrics:any[]=[];
  const layout=async(page:Page,label:string)=>{
    await page.locator('main').waitFor();
    const metric=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,main:document.querySelectorAll('main').length,h1:document.querySelectorAll('h1').length}));
    metrics.push({label,...metric});assert.ok(metric.scroll<=metric.width+1,`${label}: horizontal overflow ${metric.scroll}/${metric.width}`);assert.equal(metric.main,1);assert.equal(metric.h1,1);
    await page.screenshot({path:`${evidence}/${base?'subpath':'root'}-${label}.png`,fullPage:true});
  };
  try{
    let ready=false;for(let i=0;i<80;i++){if(server.exitCode!==null)throw new Error('Production server failed to start: '+serverLogs);try{if((await fetch(`${origin}${base}/api/health`)).ok){ready=true;break;}}catch{}await delay(100);}assert.ok(ready,'standalone readiness');
    const context=await browser.newContext({viewport:{width:390,height:844}});
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await context.addInitScript(()=>{(window as any).__csp=[];document.addEventListener('securitypolicyviolation',event=>{(window as any).__csp.push({directive:event.effectiveDirective,disposition:event.disposition});});});
    const page=await context.newPage();currentPage=page;page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>void dialog.accept());
    const login=async(target:string,key=identities[0].key)=>{await page.goto(`${origin}${base}/login?reauth=1&returnTo=${encodeURIComponent(base+target)}`);await page.getByLabel('Torn API key',{exact:true}).fill(key);await page.getByRole('button',{name:'Verify & Enter',exact:true}).click();await page.waitForURL(`${origin}${base}${target}`);};
    await page.goto(`${origin}${base}/guides/new`);assert.equal(new URL(page.url()).pathname,`${base}/login`);
    await page.setViewportSize({width:320,height:780});await layout(page,'login-320');
    const loginResponse=await page.request.get(`${origin}${base}/login`);assert.doesNotMatch(loginResponse.headers()['content-security-policy']??'',/script-src[^;]*unsafe-inline/);
    await login('/guides/new');await page.getByLabel('Title',{exact:true}).waitFor();
    const cookie=(await context.cookies()).find(cookie=>cookie.name==='rosharan_jwt');assert.ok(cookie?.httpOnly);assert.ok(cookie?.secure);
    const payload=JSON.parse(Buffer.from(cookie!.value.split('.')[1],'base64url').toString());assert.equal(payload.apiKey,undefined);assert.equal(payload.key,undefined);
    const row=(await pool.query('SELECT credential FROM sessions WHERE id=$1',[payload.sid])).rows[0];assert.ok(row?.credential);assert.ok(!row.credential.includes(identities[0].key));
    const persisted=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));assert.ok(!persisted.includes(identities[0].key));
    await page.getByLabel('Title',{exact:true}).fill('Integration disposable guide');await page.getByLabel('URL Slug',{exact:true}).fill('integration-disposable-guide');
    await page.getByLabel('Description',{exact:true}).fill('Synthetic integrated preview and persistence');
    await page.getByLabel('Content (Markdown)').fill('## Safe integrated heading\n\n**Saved content**\n<script>window.integrationPwned=1</script><img src="x" onerror="window.integrationPwned=1">');
    await page.getByRole('button',{name:'Preview',exact:true}).click();await page.getByRole('region',{name:'Guide preview'}).getByRole('heading',{name:'Safe integrated heading'}).waitFor();
    assert.equal(await page.evaluate(()=>(window as any).integrationPwned),undefined);assert.equal(await page.getByRole('region',{name:'Guide preview'}).locator('script,[onerror]').count(),0);
    await layout(page,'editor-320');
    // Real persistence, then a stale concurrent edit must fail without replacing either editor's text.
    await page.getByRole('button',{name:'Publish Guide',exact:true}).click();await page.waitForURL(`${origin}${base}/guides/integration-disposable-guide`);
    const saved=(await pool.query("SELECT revision FROM guides WHERE slug='integration-disposable-guide'")).rows[0];assert.equal(saved.revision,1);
    const second=await context.newPage();second.on('pageerror',error=>errors.push(error.message));await second.goto(`${origin}${base}/tools/dashboard`);await second.locator('[data-dashboard]').waitFor();await second.getByRole('button',{name:'Refresh dashboard',exact:true}).waitFor();
    const dash=await second.request.get(`${origin}${base}/api/dashboard`);assert.equal(dash.status(),200);const dashboard=await dash.json();assert.equal(dashboard.faction.id,55523);
    for(const size of [{width:320,height:780,name:'320'},{width:390,height:844,name:'390'},{width:667,height:320,name:'landscape'}]){
      await page.setViewportSize(size);await page.goto(`${origin}${base}/war`);await page.getByRole('button',{name:'Load Report',exact:true}).waitFor();await layout(page,`war-${size.name}`);
      await page.goto(`${origin}${base}/tools/dashboard`);await page.locator('[data-dashboard]').waitFor();await layout(page,`dashboard-${size.name}`);
    }
    await page.setViewportSize({width:390,height:844});await page.addStyleTag({content:'html {font-size:200% !important}'});await layout(page,'dashboard-text200');
    await page.evaluate(()=>{const script=document.createElement('script');script.textContent='window.integrationUnapproved=1';document.body.append(script);const button=document.createElement('button');button.setAttribute('onclick','window.integrationHandler=1');document.body.append(button);button.click();});
    assert.equal(await page.evaluate(()=>(window as any).integrationUnapproved),undefined);assert.equal(await page.evaluate(()=>(window as any).integrationHandler),undefined);
    const violations=await page.evaluate(()=>(window as any).__csp);assert.ok(violations.some((event:any)=>event.directive==='script-src-elem'));assert.ok(violations.some((event:any)=>event.directive==='script-src-attr'));
    await page.goto(`${origin}${base}/guides/integration-disposable-guide/edit`);await page.getByLabel('Title',{exact:true}).fill('Unsaved after expiry');
    await pool.query('UPDATE sessions SET revoked_at=$2,credential=NULL WHERE id=$1',[payload.sid,Date.now()]);
    await page.getByRole('button',{name:'Save Changes',exact:true}).click();await page.getByRole('link',{name:'Sign in to continue',exact:true}).waitFor();assert.equal(await page.getByLabel('Title',{exact:true}).inputValue(),'Unsaved after expiry');
    await login('/guides/integration-disposable-guide/edit');await page.getByRole('button',{name:'Recover draft',exact:true}).click();assert.equal(await page.getByLabel('Title',{exact:true}).inputValue(),'Unsaved after expiry');
    await second.bringToFront();await second.reload();await second.getByText(identities[0].name,{exact:true}).waitFor();await second.getByRole('button',{name:'Leave',exact:true}).click();await second.waitForURL(`${origin}${base}/login`);
    await page.getByRole('link',{name:'Sign in to continue',exact:true}).waitFor();assert.equal(await page.getByLabel('Title',{exact:true}).inputValue(),'');
    await page.bringToFront();await login('/tools/dashboard');await second.goto(`${origin}${base}/tools/dashboard`);await second.getByText(identities[0].name,{exact:true}).waitFor();
    await login('/tools/dashboard',identities[1].key);await second.getByText(identities[1].name,{exact:true}).waitFor();
    const switched=await page.request.get(`${origin}${base}/api/dashboard`);assert.equal((await switched.json()).faction.id,53765);
    assert.deepEqual(errors,[]);await context.close();
    await writeFile(`${evidence}/${base?'subpath':'root'}-metrics.json`,JSON.stringify({metrics,errors,syntheticUpstream:true,strictCsp:true,realEncryptedSessions:true},null,2)+'\n');
  }catch(error){await currentPage?.screenshot({path:`${evidence}/${base?'subpath':'root'}-failure.png`,fullPage:true}).catch(()=>{});throw error;}
  finally{await browser.close();if(server.exitCode===null){const exited=once(server,'exit');server.kill('SIGTERM');if(!await Promise.race([exited.then(()=>true),delay(5000).then(()=>false)])){server.kill('SIGKILL');await exited;}}
    await pool.query("DELETE FROM guides WHERE slug='integration-disposable-guide'");await pool.query('DELETE FROM sessions WHERE (authority->>\'id\')::bigint=ANY($1::bigint[])',[identities.map(user=>user.id)]);await pool.end();await rm(temporary,{recursive:true,force:true});}
});
