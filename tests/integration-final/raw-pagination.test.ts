import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {resolve} from 'node:path';

test('initial raw search debounce cannot reset a page selected after the first response', {skip:process.env.RAW_PAGINATION_BROWSER!=='1',timeout:15000},async()=>{
 const bundle=await build({stdin:{contents:`import {createRoot} from 'react-dom/client';import {RawEventsPanel} from './src/components/war/RawEventsPanel';createRoot(document.getElementById('app')).render(<RawEventsPanel source={{version:1,from:100,to:200,warId:null,warResult:'unknown'}}/>);`,resolveDir:resolve('.'),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'import.meta.env.BASE_URL':'"/"','process.env.NODE_ENV':'"production"'}});
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();await page.route('**/*',route=>route.abort());
  await page.setContent('<html><body><div id="app"></div></body></html>');
  await page.evaluate(()=>{
   const fixture=window as any;fixture.rawRequests=[];fixture.debounces=new Map();let sequence=1000000;
   const nativeSet=window.setTimeout.bind(window),nativeClear=window.clearTimeout.bind(window);
   window.setTimeout=((fn:any,delay:number,...args:any[])=>{if(delay===300){const id=sequence++;fixture.debounces.set(id,()=>fn(...args));return id;}return nativeSet(fn,delay,...args);})as any;
   window.clearTimeout=(id:Parameters<typeof window.clearTimeout>[0])=>{if(fixture.debounces.has(id))fixture.debounces.delete(id);else nativeClear(id);};
   fixture.releaseDebounces=()=>{const callbacks=[...fixture.debounces.values()];fixture.debounces.clear();for(const callback of callbacks)callback();};
   window.fetch=async input=>{const url=new URL(String(input),'http://fixture.test');fixture.rawRequests.push(url.search);const next=url.searchParams.has('cursor');return Response.json({rows:[{id:next?51:1,started:150,attacker_name:'Synthetic member',result:'Hospitalized'}],nextCursor:next?null:'page-two'});};
  });
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.locator('[data-event-id="1"]').waitFor();
  await page.getByRole('button',{name:'Next events',exact:true}).click();
  await page.locator('[data-event-id="51"]').waitFor();
  await page.evaluate(()=>{(window as any).releaseDebounces();});
  await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  assert.equal(await page.locator('[data-event-id="51"]').count(),1,'the already-selected page must survive initial debounce completion');
  assert.equal(await page.evaluate(()=>(window as any).rawRequests.length),2,'initial empty search must not refetch page one');
 }finally{await browser.close();}
});

// Keep React, apiFetch and the rendered controls real; only the network and
// 300 ms search timers are controlled so page selection precedes the callback.
for (const component of ['raw', 'history'] as const) {
 test(`${component} pagination survives unchanged searches but resets for a debounced changed search`, {skip:process.env.RAW_PAGINATION_BROWSER!=='1',timeout:15000},async()=>{
  const raw=component==='raw';
  const bundle=await build({stdin:{contents:`import {createRoot} from 'react-dom/client';import {${raw?'RawEventsPanel':'ReportHistory'}} from './src/components/war/${raw?'RawEventsPanel':'ReportHistory'}';const root=createRoot(document.getElementById('app'));window.unmount=()=>root.unmount();root.render(${raw?'<RawEventsPanel source={{version:1,from:100,to:200,warId:null,warResult:"unknown"}}/>':'<ReportHistory canManage={false} disabled={false} refreshKey={0} onLoad={()=>{}} onArchived={()=>{}} isOriginCurrent={()=>true}/>'});`,resolveDir:resolve('.'),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'import.meta.env.BASE_URL':'"/"','process.env.NODE_ENV':'"production"'}});
  const browser=await chromium.launch({headless:true});
  try {
   const page=await browser.newPage();await page.route('**/*',route=>route.abort());
   await page.setContent('<html><body><div id="app"></div></body></html>');
   await page.evaluate((raw)=>{
    const fixture=window as any;fixture.requests=[];fixture.debounces=new Map();let sequence=1000000;
    const nativeSet=window.setTimeout.bind(window),nativeClear=window.clearTimeout.bind(window);
    window.setTimeout=((fn:any,delay:number,...args:any[])=>{if(delay===300){const id=sequence++;fixture.debounces.set(id,()=>fn(...args));return id;}return nativeSet(fn,delay,...args);})as any;
    window.clearTimeout=(id:Parameters<typeof window.clearTimeout>[0])=>{if(fixture.debounces.has(id))fixture.debounces.delete(id);else nativeClear(id);};
    fixture.releaseDebounces=()=>{const callbacks=[...fixture.debounces.values()];fixture.debounces.clear();for(const callback of callbacks)callback();};
    window.fetch=async input=>{
     const url=new URL(String(input),'http://fixture.test');fixture.requests.push(url.search);
     const next=raw?url.searchParams.has('cursor'):url.searchParams.get('offset')==='25';
     const q=url.searchParams.get('q')||'all';
     return raw
      ?Response.json({rows:[{id:next?51:1,started:150,attacker_name:q,result:'Hospitalized'}],nextCursor:next?null:'page-two'})
      :Response.json([{id:next?'report-26':'report-1',name:`${q} report ${next?26:1}`,revision:1,created_at:100,updated_at:200,archived_at:null,war_result:'unknown'}],{headers:{'X-Has-More':String(!next)}});
    };
   },raw);
   const settle=()=>page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
   const release=async()=>{await page.evaluate(()=>(window as any).releaseDebounces());await settle();};
   const requests=()=>page.evaluate(()=>(window as any).requests as string[]);
   const next=page.getByRole('button',{name:raw?'Next events':'Next reports',exact:true});
   const search=page.getByRole('searchbox',{name:raw?'Search raw events':'Search saved reports'});
   const first=raw?page.locator('[data-event-id="1"]'):page.getByRole('button',{name:'Open all report 1',exact:true});
   const second=raw?page.locator('[data-event-id="51"]'):page.getByRole('button',{name:'Open all report 26',exact:true});
   await page.addScriptTag({content:bundle.outputFiles[0].text});
   await first.waitFor();await next.click();await second.waitFor();
   await release();
   assert.equal(await second.count(),1,'initial unchanged search must preserve the selected second page');
   assert.equal((await requests()).length,2,'initial unchanged search must not request page one');

   await search.fill('   ');await release();
   assert.equal(await second.count(),1,'equivalent normalized search must preserve pagination');
   assert.equal((await requests()).length,2);

   await search.fill('abandoned');await settle();
   await search.fill('  target  ');await settle();
   assert.equal((await requests()).length,2,'changed search must wait for its debounce');
   await release();
   const changed=raw?page.getByRole('cell',{name:'target',exact:true}):page.getByRole('button',{name:'Open target report 1',exact:true});
   await changed.waitFor();
   const changedRequests=await requests();
   assert.equal(changedRequests.length,3,'superseded search must be cancelled');
   const query=new URLSearchParams(changedRequests[2]);
   assert.equal(query.get('q'),'target');
   assert.equal(raw?query.has('cursor'):query.get('offset'),raw?false:'0','changed query starts on page one');

   await next.click();
   if(raw)await page.locator('[data-event-id="51"]').waitFor();
   else await page.getByRole('button',{name:'Open target report 26',exact:true}).waitFor();
   await search.fill('target ');await release();
   assert.equal((await requests()).length,4,'unchanged applied query must preserve its second page');
   await search.fill('pending');await settle();
   await page.evaluate(()=>(window as any).unmount());await release();
   assert.equal((await requests()).length,4,'unmount must cancel pending search');
  } finally {await browser.close();}
 });
}
