import { openWarDisclosure } from '../helpers/war-disclosures.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
const base=new URL(process.env.ROLE_BROWSER_URL);
assert.equal(base.hostname,'127.0.0.1');assert.notEqual(base.port,'4321');
const evidence=process.env.ROLE_BROWSER_EVIDENCE;
const browser=await chromium.launch({headless:true});
const path=part=>new URL(base.pathname.replace(/\/$/,'')+part,base.origin).href;
const low=['Recruit','Squire','Knight','Bondsmith','Member'];
const high=['Commander','Lord Commander','Leader','Co-leader'];
const errors=[];
try{
 for(const width of [1440,320]){
  const ctx=await browser.newContext({viewport:{width,height:1000}});
  await ctx.route('**/*',route=>new URL(route.request().url()).origin===base.origin?route.continue():route.abort());
  await ctx.addInitScript(key=>localStorage.setItem(key,'off'),`rosharan-effects:v1:${base.pathname.replace(/\/+$/, '') || '/'}`);
  await ctx.addCookies([{name:'rosharan_jwt',value:'synthetic-role-browser',url:base.href}]);
  const page=await ctx.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
  for(const rank of [...low,...high]){
   await ctx.addCookies([{name:'rosharan_dev_role',value:encodeURIComponent(rank),url:base.href}]);
   const warCalls=[];const onRequest=request=>{if(request.url().includes('/api/war/'))warCalls.push(request.url());};page.on('request',onRequest);
   await page.goto(path('/war'));
   await openWarDisclosure(page,'war-report-history');
   await page.getByRole('button',{name:'Open Verified saved war',exact:true}).waitFor();
   const manages=high.includes(rank);
   assert.equal(await page.getByRole('button',{name:'View report',exact:true}).count(),manages?1:0,rank);
   if(!manages){assert.equal(await page.getByLabel('War ID').count(),0);assert.equal(warCalls.some(url=>/import-jobs|raw-events|\/report\?/.test(url)),false);}
   await page.getByRole('button',{name:'Open Verified saved war',exact:true}).click();
   await page.getByRole('heading',{name:'Report: Verified saved war',exact:true}).waitFor();
   assert.ok(await page.getByRole('button',{name:/Export.*CSV/i}).count() >= 2, 'saved exports remain available');
   if(!manages) { assert.equal(await page.getByRole('button',{name:'Save payouts',exact:true}).count(),0); await page.getByText('Synthetic Commander: $100', {exact:false}).waitFor(); }
   await page.getByRole('button',{name:'Open Legacy saved war',exact:true}).click();
   await page.getByRole('heading',{name:'Report: Legacy saved war',exact:true}).waitFor();
   assert.equal(await page.getByRole('button',{name:'Save payouts',exact:true}).count(),0,rank);
   assert.equal(await page.getByRole('button',{name:'Reset amounts',exact:true}).count(),0,rank);
   assert.equal(await page.getByRole('link',{name:'Open payment',exact:true}).count(),0,rank);
   assert.equal(await page.getByRole('button',{name:'Archive Legacy saved war',exact:true}).count(),0,rank);
   assert.equal(await page.getByRole('button',{name:'Attack and revive details',exact:true,includeHidden:true}).count(),manages?1:0,rank);
   const keys=await page.evaluate(()=>[...(document.archiveReadyKeys??[])]);
   for(const key of ['war-permissions','war-source','war-imports','war-history'])assert.ok(keys.includes(key),`${rank} settles ${key}`);
   const geom=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(geom.scroll<=geom.width,JSON.stringify({rank,...geom}));
   if(evidence && ['Recruit','Commander'].includes(rank)){await mkdir(evidence,{recursive:true});await page.screenshot({path:join(evidence,`${base.pathname==='/'?'root':'subpath'}-${width}-${rank}.png`),fullPage:true});}
   await page.getByRole('link',{name:'Accolades',exact:true}).click();
   await page.getByRole('heading',{name:'War Accolades',exact:true}).waitFor();assert.equal(await page.getByText('Unable to load accolades.',{exact:false}).count(),0);
   const direct=await ctx.request.get(path('/war/accolades?snapshotId=unknown'));assert.equal(direct.status(),manages?410:403);
   page.off('request',onRequest);
  }
  await ctx.close();
 }
 assert.deepEqual(errors,[]);console.log(`PASS war-rank browser ${base.pathname}: 18 rank/viewport cases, saved legacy accolades and live-access gates`);
}finally{await browser.close();}
