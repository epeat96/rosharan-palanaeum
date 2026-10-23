import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { workerTraffic, normalTraffic, assertBudget } from '../helpers/import-budget-traffic.ts';
import { chromium } from 'playwright';
import { isolatedDevServer } from '../helpers/isolated-dev-server.mjs';
const root=fileURLToPath(new URL('./fixture/',import.meta.url));
const clean=Object.fromEntries(['PATH','HOME','TMPDIR','USER','SHELL'].filter(key=>process.env[key]).map(key=>[key,process.env[key]]));
const worker=await workerTraffic();
const browser=await chromium.launch({headless:true});
try {
 for(const base of ['/','/palanaeum/']) {
  const server=await isolatedDevServer(root,{...clean,NODE_ENV:'development',BASE_PATH:base});
  let context;
  try {
   await server.start();
   context=await browser.newContext();
   const page=await context.newPage();
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   const epoch=Date.UTC(2026,0,1);
   await page.clock.install({time:epoch});
   await page.clock.pauseAt(epoch);
   await page.addInitScript(()=>{
    const original=window.fetch;
    window.importRequests=[];window.importPending=0;
    window.fetch=async(...args)=>{
     window.importRequests.push({url:String(args[0]),at:Date.now()});window.importPending++;
     try{return await original(...args);}finally{window.importPending--;}
    };
   });
   const stage={status:'running',pages:1,rows:0,inserted:0,duplicates:0,checkpoint:1,updatedAt:epoch,error:null};
   let rateLimited=false;
   const job={id:'synthetic-job',status:'running',from:1,to:1000,factionId:55523,createdAt:epoch,updatedAt:epoch,cancelRequested:false,partial:false,stages:{attacks:stage,revives:stage}};
   await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==server.origin)return route.abort();
    if(url.pathname.startsWith(`${base}api/`)){
     if(rateLimited && url.pathname.endsWith('/synthetic-job'))return route.fulfill({status:429,headers:{'Retry-After':'120'},json:{error:'Try later'}});
     return route.fulfill({json:{ok:true,jobs:[job],job}});
    }
    return route.continue();
   });
   await page.goto(server.origin+base);
   await page.getByRole('button',{name:'Cancel import',exact:true}).waitFor();
   const start=await page.evaluate(()=>Date.now());
   for(let i=0;i<360;i++) {
    await page.clock.runFor(1000);
    await page.waitForFunction(()=>window.importPending===0,undefined,{polling:10});
   }
   const requests=await page.evaluate(()=>window.importRequests);
   const polls=requests.filter(request=>request.url.endsWith('/synthetic-job'));
   assert.ok(polls.length>=30,'live progress keeps refreshing over six simulated minutes');
   for(const request of requests)assert.ok(request.url.startsWith(`${base}api/war/import-jobs`),request.url);
   const max=Math.max(...polls.map(request=>polls.filter(other=>other.at>request.at-60_000&&other.at<=request.at).length));
   assert.ok(max<=6,`${base}: ${max} fresh poll proofs/minute leaves insufficient worker/action headroom`);
   const combinedMax=assertBudget([
    ...worker.requests.filter(request=>request.at<=360_000),...normalTraffic(360_000),
    ...polls.map(request=>({at:request.at-start,kind:'actual browser progress proof'})),
   ]);
   assert.ok(combinedMax<=50,`${base}: combined worker/browser/normal activity ${combinedMax}/sliding minute`);
   rateLimited=true;
   await page.clock.runFor(10_000);
   await page.getByRole('alert').waitFor();
   const beforeBackoff=await page.evaluate(()=>window.importRequests.length);
   for(let i=0;i<11;i++) {
    await page.clock.runFor(10_000);
    await page.waitForFunction(()=>window.importPending===0,undefined,{polling:10});
   }
   assert.equal(await page.evaluate(()=>window.importRequests.length),beforeBackoff,'honor Retry-After without repeated authority proofs');
   assert.equal(await page.getByRole('button',{name:'Cancel import',exact:true}).isEnabled(),true,'temporary quota rejection retains the current job');
   rateLimited=false;
   await page.clock.runFor(10_000);
   await page.waitForFunction(()=>window.importPending===0,undefined,{polling:10});
   await page.getByRole('alert').waitFor({state:'hidden'});
   assert.deepEqual(errors,[]);
   console.log(`PASS ${base}: ${polls.length} actual panel polls over six clock minutes, maximum ${max} polls and ${combinedMax} combined requests/sliding minute; 120s cooldown retained job and recovered`);
  }catch(error){console.error(server.logs());throw error;}finally{await context?.close();await server.close();}
 }
}finally{await browser.close();await rm(new URL('./fixture/.astro/',import.meta.url),{recursive:true,force:true});}
