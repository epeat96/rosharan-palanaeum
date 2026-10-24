import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './helpers/workflow-harness';

for (const deepLink of [false,true]) test(`member receives saved report errors${deepLink ? ' from a deep link' : ' while preserving the last valid report'}`,async()=>{
  const h=harness({canManage:false,search:deepLink?'?reportId=A':''});
  if(deepLink)h.failSaved(true);
  await h.flush();
  if(!deepLink){
    await h.click('A');
    const release=h.holdJSON('GET /api/war/reports/id/B');
    const loading=h.click('B');await h.flush();
    assert.match(h.text(),/Loading saved report…/);assert.match(h.text(),/Report: A/);
    release();await loading;
    await h.click('A');h.failSaved(true);await h.click('B');assert.match(h.text(),/Report: A/);
  }
  assert.match(h.text(),/Could not open this saved report/);
  const feedback=h.find('div',node=>node.props.role==='status'&&JSON.stringify(node.props.children).includes('Could not open this saved report'));
  assert.equal(feedback['aria-live'],'polite');
  assert.doesNotMatch(h.text(),/View report|Attack and revive details/);
});

for(const trust of ['legacy-unverified','server-generated','unknown',undefined] as const)test(`conflict metadata without trust resolves authoritative ${trust??'unavailable lookup'} trust before offering mutations`,async()=>{
 const h=harness();await h.flush();await h.click('View report');h.name('A');h.reports.A.trust=trust;
 // A real 409 only guarantees this minimal identity/revision metadata.
 h.saveConflict({id:'A',name:'A',revision:1});
 if(trust===undefined)h.failSaved(true);
 await h.click('Save report');
 assert.ok(h.http.some(r=>r.endpoint==='/api/war/reports/A'),'resolve authoritative report trust');
 if(trust==='server-generated'){
  assert.equal(h.button('Replace report').disabled,false);assert.equal(h.button('Make a new copy').disabled,false);
  await h.click('Replace report');
  const replacement=JSON.parse(h.http.filter(r=>r.options?.method==='POST').at(-1)!.options.body);
  assert.equal(replacement.operation,'replace');assert.equal(replacement.id,'A');assert.equal(replacement.expectedRevision,1);
  await h.click('Make a new copy');await h.click('Save new copy');
  const version=JSON.parse(h.http.filter(r=>r.options?.method==='POST').at(-1)!.options.body);
  assert.equal(version.operation,'version');assert.equal(version.id,'A');assert.equal(version.expectedRevision,1);
 }else{
  assert.doesNotMatch(h.text(),/Replace report|Make a new copy/);
  assert.match(h.text(),/choose a new name|only be viewed|could not be checked/i);
 }
 assert.equal(h.http.filter(r=>r.options?.method==='POST').length,trust==='server-generated'?3:1);
});
