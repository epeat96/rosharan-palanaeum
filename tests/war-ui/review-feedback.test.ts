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
    assert.match(h.text(),/Loading saved report…/);assert.match(h.text(),/Viewing: A/);
    release();await loading;
    await h.click('A');h.failSaved(true);await h.click('B');assert.match(h.text(),/Viewing: A/);
  }
  assert.match(h.text(),/Error loading saved report: Saved report unavailable/);
  const feedback=h.find('div',node=>node.props.role==='status'&&JSON.stringify(node.props.children).includes('Error loading saved report'));
  assert.equal(feedback['aria-live'],'polite');
  assert.doesNotMatch(h.text(),/Load Report|Raw Data/);
});

for(const trust of ['legacy-unverified','server-generated','unknown',undefined] as const)test(`conflict metadata without trust resolves authoritative ${trust??'unavailable lookup'} trust before offering mutations`,async()=>{
 const h=harness();await h.flush();await h.click('Load Report');h.name('A');h.reports.A.trust=trust;
 // A real 409 only guarantees this minimal identity/revision metadata.
 h.saveConflict({id:'A',name:'A',revision:1});
 if(trust===undefined)h.failSaved(true);
 await h.click('Save As');
 assert.ok(h.http.some(r=>r.endpoint==='/api/war/reports/A'),'resolve authoritative report trust');
 if(trust==='server-generated'){
  assert.equal(h.button('Replace revision 1').disabled,false);assert.equal(h.button('Prepare new version').disabled,false);
  await h.click('Replace revision 1');
  const replacement=JSON.parse(h.http.filter(r=>r.options?.method==='POST').at(-1)!.options.body);
  assert.equal(replacement.operation,'replace');assert.equal(replacement.id,'A');assert.equal(replacement.expectedRevision,1);
  await h.click('Prepare new version');await h.click('Create version');
  const version=JSON.parse(h.http.filter(r=>r.options?.method==='POST').at(-1)!.options.body);
  assert.equal(version.operation,'version');assert.equal(version.id,'A');assert.equal(version.expectedRevision,1);
 }else{
  assert.doesNotMatch(h.text(),/Replace revision 1|Prepare new version/);
  assert.match(h.text(),/Choose a different name|read-only|could not be verified/i);
 }
 assert.equal(h.http.filter(r=>r.options?.method==='POST').length,trust==='server-generated'?3:1);
});
