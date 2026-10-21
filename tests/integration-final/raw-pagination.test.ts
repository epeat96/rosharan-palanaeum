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
   window.clearTimeout=(id:number)=>{if(fixture.debounces.has(id))fixture.debounces.delete(id);else nativeClear(id);};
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
