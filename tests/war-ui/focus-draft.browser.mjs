import { openWarDisclosure } from '../helpers/war-disclosures.mjs';
// Real React parent/panel smoke, synthetic HTTP only; no configured DB or Torn access.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { isolatedDevServer } from '../helpers/isolated-dev-server.mjs';
import { report as makeReport, member } from '../exports-charts/fixtures.ts';
const clean = Object.fromEntries(['PATH','HOME','TMPDIR','USER','SHELL'].filter(key=>process.env[key]).map(key=>[key,process.env[key]]));
const browser = await chromium.launch({headless:true});
try {
 for (const base of ['/', '/focus-fixture/']) {
  const server=await isolatedDevServer(fileURLToPath(new URL('./fixture/',import.meta.url)),{...clean,BASE_PATH:base});
  try {
   await server.start();
   for (const width of [1440,375]) {
    const ctx=await browser.newContext({viewport:{width,height:1000}});
    let actor={id:99,factionId:53765};let manages=true;let authStatus=200;let held;let release;let savedFailure=false;let trust='server-generated';const writes=[];const errors=[];
    const metadata=()=>({id:'A',name:'Draft war',revision:1,created_at:1,updated_at:1,archived_at:null,trust,war_result:'victory'});
    const report=makeReport();report.meta.ourFactionId=53765;report.attacks.members=[member({member:'Kaladin'})];
    report.provenance={version:1,from:1772323200,to:1772409599,warId:null,outcome:'victory',factionId:53765,trust:'server-generated'};
    const page=await ctx.newPage();page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
    await ctx.route('**/*',async route=>{
      const req=route.request();const url=new URL(req.url());
      if(url.origin!==server.origin)return route.abort();
      if(!url.pathname.includes('/api/'))return route.continue();
      assert.ok(url.pathname.startsWith(base+'api/'),url.pathname);
      const path=url.pathname.slice(base.length-1);let data;let status=200;
      if(path==='/api/users/me'){
        if(held)await held;status=authStatus;data={...actor,name:'Synthetic Commander',position:manages?'Commander':'Member',hasCredential:true,can_manage_reports:manages,can_manage_payouts:manages,can_manage_permissions:false,can_edit_guides:false};
      } else if(req.method()!=='GET') {writes.push(path);status=409;data={error:'Name conflict',existing:{id:'A',name:'Draft war',revision:1}};}
      else if(path==='/api/war/import-jobs')data={ok:true,jobs:[]};
      else if(path==='/api/war/reports')data=[metadata()];
      else if(path.startsWith('/api/war/reports/')){status=savedFailure?503:200;data=savedFailure?{error:'Unavailable'}:{...report,report:metadata()};}
      else if(path==='/api/war/report')data={...report,snapshotToken:'synthetic-snapshot-token',snapshotId:'synthetic-snapshot',warResult:'victory'};
      else if(path==='/api/war/raw-events')data={rows:[],hasMore:false};
      else throw new Error(`Unexpected fixture HTTP ${path}`);
      await route.fulfill({status,json:data});
    });
    const verified=()=>page.waitForFunction(()=>document.querySelector('.war-report')?.getAttribute('aria-busy')!=='true');
    const open=async()=>{await verified();await openWarDisclosure(page,'war-report-history');await page.getByRole('button',{name:'Open Draft war',exact:true}).click();};
    const view=()=>page.getByRole('heading',{name:'Viewing: Draft war',exact:true});
    const visible=locator=>locator.filter({visible:true});
    const field=label=>visible(page.getByRole('textbox',{name:label,exact:true}));
    const financial=['Gross cache-sale cash ($)','War expenses and reimbursements ($)','RA deduction (%)','Faction deduction (%)'];
    const labels=[...financial,'Bonus cash for Kaladin','Earned shares for Kaladin','Amount ($) for Kaladin'];
    const value=async label=>visible(page.getByRole(label==='Earned shares for Kaladin'?'spinbutton':'textbox',{name:label,exact:true})).inputValue();
    await page.goto(server.origin+base);await open();await view().waitFor();
    const keys=await page.evaluate(()=>[...(document.archiveReadyKeys??[])]);
    for(const key of ['war-permissions','war-source','war-imports','war-history'])assert.ok(keys.includes(key),key);
    for(const [i,label]of financial.entries())await field(label).fill(['1000','100','10','20'][i]);
    await visible(page.getByRole('checkbox',{name:'Receives bonus for Kaladin',exact:true})).check();await field('Bonus cash for Kaladin').fill('7');
    await visible(page.getByRole('spinbutton',{name:'Earned shares for Kaladin',exact:true})).fill('1.75');await field('Amount ($) for Kaladin').fill('500');
    const before=await Promise.all(labels.map(value));
    held=new Promise(done=>{release=done;});await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.getByText('Checking report permissions…',{exact:true}).waitFor({state:'attached'});await view().waitFor();
    assert.equal(await page.getByRole('button',{name:'Accept Payout',exact:true}).isDisabled(),true);
    assert.equal(await page.getByRole('button',{name:'Raw Data',exact:true,includeHidden:true}).isDisabled(),true);
    held=undefined;release();await field(financial[0]).waitFor();assert.deepEqual(await Promise.all(labels.map(value)),before);assert.deepEqual(writes,[]);
    await field(financial[1]).fill('101');assert.equal(await value(financial[1]),'101');
    // Failure clears the mounted draft and retry cannot reopen stale loaded data.
    authStatus=503;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.getByRole('button',{name:'Retry permissions',exact:true}).waitFor();assert.equal(await view().count(),0);
    authStatus=200;await page.getByRole('button',{name:'Retry permissions',exact:true}).click();await page.getByRole('button',{name:'Open Draft war',exact:true,includeHidden:true}).waitFor({state:'attached'});assert.equal(await view().count(),0);await open();assert.equal(await value(financial[0]),'');
    authStatus=401;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.getByRole('button',{name:'Retry permissions',exact:true}).waitFor();assert.equal(await view().count(),0);
    authStatus=200;await page.getByRole('button',{name:'Retry permissions',exact:true}).click();await page.getByRole('button',{name:'Open Draft war',exact:true,includeHidden:true}).waitFor({state:'attached'});await open();
    // Account/faction switches discovered by focus must discard the previous owner.
    actor={id:100,factionId:53765};await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await verified();await page.getByRole('button',{name:'Open Draft war',exact:true,includeHidden:true}).waitFor({state:'attached'});assert.equal(await view().count(),0);
    await open();actor={id:100,factionId:55523};await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.getByRole('button',{name:'Open Draft war',exact:true,includeHidden:true}).waitFor({state:'attached'});assert.equal(await view().count(),0);
    // Same-account demotion removes loaded live/raw access and leaves saved-only UX.
    actor={id:99,factionId:53765};await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.getByRole('button',{name:'Load Report',exact:true}).click();await page.getByRole('heading',{name:'Viewing Live Data',exact:true}).waitFor();
    await openWarDisclosure(page,'war-report-advanced');await page.getByRole('button',{name:'Raw Data',exact:true}).click();manages=false;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.getByText('Open a saved report above',{exact:false}).waitFor();assert.equal(await page.getByRole('heading',{name:'Viewing Live Data',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Raw Data',exact:true}).count(),0);
    await open();await view().waitFor();savedFailure=true;await open();await page.getByRole('status').filter({hasText:'Error loading saved report:'}).waitFor();await view().waitFor();savedFailure=false;
    // Deep-link failure is visible to a member as well.
    savedFailure=true;await page.goto(server.origin+base+'?reportId=A');await page.getByRole('status').filter({hasText:'Error loading saved report:'}).waitFor();savedFailure=false;
    // Minimal real conflict metadata resolves trust before controls appear.
    manages=true;await page.goto(server.origin+base);await page.getByRole('button',{name:'Load Report',exact:true}).click();await page.getByPlaceholder('Report Name...').fill('Draft war');trust='legacy-unverified';
    await page.getByRole('button',{name:'Save As',exact:true}).click();await page.getByRole('button',{name:'Reload existing report',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Replace revision 1',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Prepare new version',exact:true}).count(),0);
    for(const mode of ['server-generated','unknown']){
      trust=mode; savedFailure=mode==='unknown';
      await page.getByPlaceholder('Report Name...').fill('');await page.getByPlaceholder('Report Name...').fill('Draft war');
      await page.getByRole('button',{name:'Save As',exact:true}).click();await page.getByRole('button',{name:'Reload existing report',exact:true}).waitFor();
      assert.equal(await page.getByRole('button',{name:'Replace revision 1',exact:true}).count(),mode==='server-generated'?1:0);
      assert.equal(await page.getByRole('button',{name:'Prepare new version',exact:true}).count(),mode==='server-generated'?1:0);
    }
    assert.equal(writes.length,3);assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    console.log(`PASS focus draft, in-flight fence, failure/account/faction/demotion, member errors, legacy conflict: ${base} ${width}px`);
    await ctx.close();
   }
  } catch(error){console.error(server.logs());throw error;}finally{await server.close();}
 }
}finally{await browser.close();}
