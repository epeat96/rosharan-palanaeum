// Real parent/summary/payout, isolated server, synthetic HTTP; no account or Torn traffic.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { isolatedDevServer } from '../helpers/isolated-dev-server.mjs';
import { openWarDisclosure } from '../helpers/war-disclosures.mjs';
import { report as makeReport, member } from '../exports-charts/fixtures.ts';
const clean=Object.fromEntries(['PATH','HOME','TMPDIR','USER','SHELL'].filter(key=>process.env[key]).map(key=>[key,process.env[key]]));
const evidence='release-evidence/war-mobile-flow';mkdirSync(evidence,{recursive:true});
const browser=await chromium.launch({headless:true});
try {
 for(const base of ['/','/mobile-fixture/']){
  const server=await isolatedDevServer(fileURLToPath(new URL('./fixture/',import.meta.url)),{...clean,BASE_PATH:base});
  try{
   await server.start();
   for(const width of [320,375,1440]){
    const context=await browser.newContext({viewport:{width,height:900}});const page=await context.newPage();page.setDefaultTimeout(15000);
    const errors=[];let manages=true;let failSaved=false;page.on('pageerror',e=>errors.push(e.message));
    const report=makeReport();report.meta.ourFactionId=53765;report.attacks.members=[member({member:'Kaladin'})];
    report.provenance={version:1,from:1772323200,to:1772409599,warId:'46631',outcome:'victory',factionId:53765,trust:'server-generated'};
    const metadata={id:'A',name:'Mobile operation',revision:3,created_at:1,updated_at:1,archived_at:null,trust:'server-generated',war_result:'victory'};
    await context.route('**/*',async route=>{
     const url=new URL(route.request().url());if(url.origin!==server.origin)return route.abort();
     if(!url.pathname.includes('/api/'))return route.continue();assert.ok(url.pathname.startsWith(base+'api/'));
     const path=url.pathname.slice(base.length-1);let data;let status=200;
     if(path==='/api/users/me')data={id:99,factionId:53765,name:'Synthetic Commander',position:manages?'Commander':'Member',hasCredential:true,can_edit_guides:false,can_manage_permissions:false,can_manage_reports:manages,can_manage_payouts:manages};
     else if(path==='/api/war/import-jobs')data={ok:true,jobs:[]};
     else if(path==='/api/war/reports')data=[metadata];
     else if(path.startsWith('/api/war/reports/')){status=failSaved?503:200;data=failSaved?{error:'Unavailable'}:{...report,report:metadata};}
     else if(path==='/api/war/get-war-times')data={start:1772323200,end:1772409599,warResult:'victory'};
     else if(path==='/api/war/report')data={...report,snapshotToken:'synthetic-snapshot',snapshotId:'synthetic-snapshot',warResult:'victory'};
     else if(path==='/api/war/raw-events')data={rows:[],hasMore:false};
     else throw new Error(`Unexpected fixture HTTP ${path}`);
     await route.fulfill({status,json:data});
    });
    await page.addInitScript(()=>{
     window.sectionScrolls=[];
     const original=Element.prototype.scrollIntoView;
     Element.prototype.scrollIntoView=function(options){window.sectionScrolls.push({id:this.id,behavior:options?.behavior});return original.call(this,options);};
    });
    await page.goto(server.origin+base);await page.getByRole('button',{name:'View report',exact:true}).waitFor();
    assert.equal(await page.getByLabel('War ID',{exact:true}).isVisible(),true);
    assert.equal(await page.getByLabel('Start Date (TCT)',{exact:true}).isVisible(),false);
    assert.equal(await page.locator('#war-report-history').evaluate(el=>el.open),false);
    assert.match(await page.locator('#war-active-source').innerText(),/Dates:/);
    const sourceSummary=page.locator('#war-source-advanced > summary');await sourceSummary.focus();await page.keyboard.press('Enter');
    await page.getByLabel('Start Date (TCT)',{exact:true}).waitFor();await sourceSummary.focus();await page.keyboard.press('Enter');
    await page.getByLabel('War ID',{exact:true}).fill('46631');
    assert.match(await page.locator('#war-active-source').innerText(),/War 46631 selected/);
    if(width===375)await page.screenshot({path:`${evidence}/${base==='/'?'root':'subpath'}-375-source.png`,fullPage:true});
    await page.evaluate(()=>document.documentElement.dataset.effectsMotion='off');
    await page.getByRole('button',{name:'View report',exact:true}).click();
    await page.waitForFunction(()=>document.activeElement?.id==='war-report-overview');
    assert.equal(await page.evaluate(()=>window.sectionScrolls.at(-1).behavior),'instant');
    const accolades=page.getByRole('link',{name:'Accolades',exact:true});await accolades.waitFor();
    assert.ok((await accolades.getAttribute('class')).includes('btn-primary'));
    assert.equal(await accolades.getAttribute('href'),base+'war/accolades?snapshotId=synthetic-snapshot');
    if(width===320){
      for(const enlargedWidth of [320,640]){
        await page.setViewportSize({width:enlargedWidth,height:900});await page.evaluate(()=>document.documentElement.style.fontSize='200%');
        await page.getByRole('link',{name:'Members',exact:true}).click();await page.waitForFunction(()=>document.activeElement?.id==='war-report-members');
        const enlarged=await page.evaluate(()=>({target:document.querySelector('#war-report-members').getBoundingClientRect().top,heading:document.querySelector('#war-report-members h3').getBoundingClientRect().top,nav:document.querySelector('.war-report-nav').getBoundingClientRect().bottom}));
        assert.ok(enlarged.target>=enlarged.nav&&enlarged.heading>=enlarged.nav,JSON.stringify({enlargedWidth,...enlarged}));
      }
      await page.evaluate(()=>document.documentElement.style.fontSize='');await page.setViewportSize({width,height:900});
    }
    await page.getByRole('link',{name:'Payouts',exact:true}).click();
    await page.waitForFunction(()=>document.activeElement?.id==='war-report-payouts');
    const gross=page.getByRole('textbox',{name:'Cache sales ($)',exact:true}).filter({visible:true});await gross.fill('1000');
    const targetGeometry=await page.evaluate(()=>({target:document.querySelector('#war-report-payouts').getBoundingClientRect().top,nav:document.querySelector('.war-report-nav').getBoundingClientRect().bottom}));
    assert.ok(targetGeometry.target>=targetGeometry.nav,JSON.stringify(targetGeometry));
    await page.getByRole('link',{name:'Members',exact:true}).click();await page.getByRole('link',{name:'Payouts',exact:true}).click();
    assert.equal(await gross.inputValue(),'1,000');
    const reportSummary=page.locator('#war-report-advanced > summary');await reportSummary.click();await page.getByRole('button',{name:'Attack and revive details',exact:true}).click();
    await reportSummary.click();assert.equal(await gross.inputValue(),'1,000');
    // No scroll request is caused by a same-owner permission refresh.
    const before=await page.evaluate(()=>window.sectionScrolls.length);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.getByRole('button',{name:'View report',exact:true}).waitFor();assert.equal(await gross.inputValue(),'1,000');
    assert.equal(await page.evaluate(()=>window.sectionScrolls.length),before);
    await openWarDisclosure(page,'war-report-history');await page.getByRole('button',{name:'Open Mobile operation',exact:true}).click();
    await page.getByRole('heading',{name:'Report: Mobile operation',exact:true}).waitFor();
    assert.equal(await accolades.getAttribute('href'),base+'war/accolades?reportId=A&revision=3');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(width!==320)await page.screenshot({path:`${evidence}/${base==='/'?'root':'subpath'}-${width}-loaded.png`});
    await page.getByLabel('War ID',{exact:true}).fill('999');assert.equal(await accolades.getAttribute('href'),base+'war/accolades?reportId=A&revision=3');
    failSaved=true;const beforeFailure=await page.evaluate(()=>window.sectionScrolls.length);await page.getByRole('button',{name:'Open Mobile operation',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Could not open this saved report. Try again.'}).waitFor();
    assert.equal(await page.evaluate(()=>window.sectionScrolls.length),beforeFailure);failSaved=false;
    // Smooth scrolling is optional; reduced motion always wins.
    await page.evaluate(()=>document.documentElement.dataset.effectsMotion='on');
    await page.getByRole('link',{name:'Revives',exact:true}).click();await page.waitForFunction(()=>window.sectionScrolls.at(-1)?.id==='war-report-revives');
    assert.equal(await page.evaluate(()=>window.sectionScrolls.at(-1).behavior),'smooth');
    await page.emulateMedia({reducedMotion:'reduce'});await page.getByRole('link',{name:'Overview',exact:true}).click();
    await page.waitForFunction(()=>window.sectionScrolls.at(-1)?.id==='war-report-overview');assert.equal(await page.evaluate(()=>window.sectionScrolls.at(-1).behavior),'instant');
    manages=false;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.getByText('Open a saved report to see the results.',{exact:false}).waitFor();
    assert.equal(await page.locator('#war-report-history').evaluate(el=>el.open),true);
    await page.getByRole('button',{name:'Open Mobile operation',exact:true}).click();await accolades.waitFor();
    assert.equal(await page.getByRole('button',{name:'Attack and revive details',exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'View report',exact:true}).count(),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
    console.log(`PASS mobile hierarchy, disclosures, motion/focus, draft retention, saved revision and member access: ${base} ${width}px`);
    await context.close();
   }
  }catch(e){console.error(server.logs());throw e;}finally{await server.close();}
 }
}finally{await browser.close();}
