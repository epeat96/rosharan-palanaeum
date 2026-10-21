import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './helpers/workflow-harness';

for (const [label,id,faction] of [['same faction different user',67890,55523],['different faction same user',12345,53765],['different user and faction',67890,53765]] as const) {
  test(`permission recovery invalidates loaded account data: ${label}`,async()=>{
    const h=harness();await h.flush();await h.click('A');
    const staleBegin=h.summary().onPayoutBegin;
    const origin={reportIdentity:h.summary().reportIdentity,reportName:'A'};
    h.permissionsUnavailable(true);h.sessionChange('permissions');await h.flush();
    h.actor(id,faction);h.permissionsUnavailable(false);await h.click('Retry permissions');
    assert.equal(staleBegin(origin),undefined,'old payout origin cannot begin after recovery');
    assert.ok(!h.text().includes('Viewing: A'),'account-bound report must be reloaded');
    assert.equal(h.links().length,0,'old report never gains payment links for new identity');
    assert.equal(h.requests.length,0);
  });
}

test('saved-report JSON arriving after permission recovery cannot attach old data to new account',async()=>{
  const h=harness();await h.flush();
  const release=h.holdJSON('GET /api/war/reports/id/A');
  const loading=h.click('A');await h.flush();
  h.permissionsUnavailable(true);h.sessionChange('permissions');await h.flush();
  h.actor(67890,53765);h.permissionsUnavailable(false);await h.click('Retry permissions');
  release();await loading;
  assert.ok(!h.text().includes('Viewing: A'));
  assert.equal(h.links().length,0);
});

test('late current payout ACK leaves historical revision immutable and preserves current cache',async()=>{
  const h=harness();await h.flush();await h.click('A');
  h.hold('confirm');const pending=h.click('Confirm paid');await h.flush();
  await h.openRevision('A',1);
  const historical=JSON.stringify(h.summary().report.payout);
  assert.equal(h.summary().report.payout.distribution[0].paid,false);
  h.release();await pending;
  assert.equal(JSON.stringify(h.summary().report.payout),historical,'historical payout is an immutable snapshot');
  await h.click('A');
  assert.equal(h.summary().report.payout.distribution[0].paid,true,'ACK still belongs to current origin cache');
});

test('fetch-only source outcome preserves loaded report and accolade snapshot provenance',async()=>{
  const h=harness();await h.flush();
  h.input('war-controls-war-id','46631');await h.click('Load Report');
  const before=h.text();
  assert.ok(before.includes('Outcome: victory'));
  h.outcome('defeat');await h.click('Fetch Data');
  assert.ok(h.text().includes('Outcome: victory'),'loaded outcome cannot change without a new report snapshot');
  assert.equal(h.summary().report.snapshotId,'snapshot-victory');
});

const source = {version:1,from:100,to:200,warId:null,warResult:'unknown'};
const stage=(status:string)=>({status,pages:1,rows:1,inserted:1,duplicates:0,checkpoint:100,updatedAt:1000,error:null});
const job=(status='failed',factionId=55523)=>({id:'job-A',status,from:100,to:200,factionId,createdAt:1000,updatedAt:1000,cancelRequested:false,partial:true,stages:{attacks:stage('completed'),revives:stage('failed')}});
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(done=>{resolve=done;});return {promise,resolve};}
const posts=(h:ReturnType<typeof harness>)=>h.http.filter(row=>row.options?.method==='POST');

test('unmounted import never sends after held source resolves under another account',async()=>{
  const held=deferred<typeof source>();const h=harness({importOnly:true,resolveSource:()=>held.promise});await h.flush();
  const pending=h.click('Fetch Data');await h.flush();h.unmount();h.actor(67890,53765);
  const busy=h.busy.length;held.resolve(source);await pending;
  assert.equal(posts(h).length,0,'unmount must fence the POST before dispatch');
  assert.equal(h.busy.length,busy,'stale operation cannot acknowledge busy state');
});

for(const [label,id,faction] of [['same faction different user',67890,55523],['different faction',12345,53765]] as const){
 test(`held import source is revoked on ${label}`,async()=>{
  const held=deferred<typeof source>();const h=harness({importOnly:true,resolveSource:()=>held.promise});await h.flush();
  const pending=h.click('Fetch Data');await h.flush();h.actor(id,faction);h.render();held.resolve(source);await pending;
  assert.equal(posts(h).length,0);
 });
}

test('import response JSON after identity switch cannot publish previous job',async()=>{
 const h=harness({importOnly:true});await h.flush();h.job(job());
 const release=h.holdJSON('POST /api/war/import-jobs');const pending=h.click('Fetch Data');await h.flush();
 h.actor(67890,53765);h.render();await h.flush();release();await pending;
 assert.ok(!h.text().includes('Import job-A:'),'late ACK cannot attach old job to new actor');
 assert.equal(posts(h).length,1,'already-sent write is not rolled back or repeated');
});

for(const [status,label] of [['running','Cancel import'],['failed','Retry revives only']]){
 test(`captured ${label} handler cannot mutate another identity's job`,async()=>{
  const h=harness({importOnly:true});h.job(job(status));await h.flush();await h.click('Reconnect import');const stale=h.button(label).onClick;
  h.actor(67890,53765);h.render();await h.flush();await stale();await h.flush();
  assert.equal(posts(h).length,0);
 });
}

test('unmounted history JSON cannot publish import state or busy ACK',async()=>{
 const h=harness({importOnly:true});h.job(job());
 const release=h.holdJSON('GET /api/war/import-jobs');await h.flush();h.unmount();const busy=h.busy.length;
 release();await h.flush();assert.equal(h.busy.length,busy);assert.equal(posts(h).length,0);
});
