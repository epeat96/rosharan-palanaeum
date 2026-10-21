import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../war-ui/helpers/workflow-harness';
import { initialStages } from '../../src/lib/import-job-types';

// The supported UI reconnects to durable jobs; request-bound fetch-attacks/revives
// no longer run in WarReport. These adapters retain partial-count, scoped retry,
// cooldown and unknown-outcome assertions at the actual ImportJobsPanel boundary.
async function fixture(attack: Record<string,unknown>, revive: Record<string,unknown>) {
  const h=harness({importOnly:true});
  const stages=initialStages(10,1000);
  const job={id:'synthetic-job',factionId:55523,from:10,to:100,status:'failed',createdAt:1000,updatedAt:1000,partial:true,cancelRequested:false,
    stages:{attacks:{...stages.attacks,...attack},revives:{...stages.revives,...revive}}};
  await h.flush(); h.job(job); await h.click('Reconnect import'); return {...h,job};
}
const completed={status:'completed',pages:1,rows:6,inserted:4,duplicates:2,checkpoint:null};
const failed={status:'failed',pages:1,rows:4,inserted:1,duplicates:3,checkpoint:30,error:'Torn rate limit reached; retry this stage after cooldown'};
const posts=(h:Awaited<ReturnType<typeof fixture>>)=>h.http.filter(request=>request.options?.method==='POST');

test('revive failure retains completed attack counts and displays scoped revive recovery/cooldown',async()=>{
 const h=await fixture(completed,failed);await h.flush();
 assert.match(h.text(),/Attacks: completed.*4 persisted.*2 duplicates/);
 assert.match(h.text(),/Revives: failed.*1 persisted.*3 duplicates/);
 assert.match(h.text(),/after cooldown/);assert.match(h.text(),/Partial data is retained/);
 await h.click('Retry revives only');
 assert.equal(posts(h).length,1);assert.equal(posts(h)[0].endpoint,'/api/war/import-jobs/synthetic-job/retry');
 assert.deepEqual(JSON.parse(posts(h)[0].options.body),{stage:'revives'});
 assert.equal(h.job.stages.attacks.inserted,4);assert.equal(h.job.stages.attacks.status,'completed');
});
test('partial attack failure displays committed counts and never retries revives',async()=>{
 const h=await fixture(failed,{status:'pending'});await h.flush();
 assert.match(h.text(),/Attacks: failed.*1 persisted.*3 duplicates/);
 assert.match(h.text(),/Revives: pending.*0 persisted/);assert.match(h.text(),/after cooldown/);
 await h.click('Retry attacks only');
 assert.equal(posts(h).length,1);assert.deepEqual(JSON.parse(posts(h)[0].options.body),{stage:'attacks'});
 assert.equal(h.job.stages.revives.status,'pending');
});
test('unacknowledged revive retry keeps successful attacks and does not fabricate persisted revive counts',async()=>{
 const h=await fixture(completed,failed);await h.flush();h.failImport();await h.click('Retry revives only');
 assert.match(h.text(),/Attacks: completed.*4 persisted.*2 duplicates/);
 assert.match(h.text(),/outcome is unconfirmed.*Reconnect/i);
 assert.equal(h.job.stages.revives.inserted,1);assert.match(h.text(),/Revives: failed.*1 persisted.*3 duplicates/);
 assert.equal(h.button('Retry revives only').disabled,true);
});
test('failed acknowledgement retains confirmed counts and requires reconnect without claiming no commit',async()=>{
 const h=await fixture({...failed,inserted:0,duplicates:0,rows:2,error:'Import page could not be processed; committed pages are retained'},{status:'pending'});
 await h.flush();h.failImport();await h.click('Retry attacks only');
 assert.match(h.text(),/Attacks: failed.*2 rows seen.*0 persisted/);
 assert.match(h.text(),/committed pages are retained/);assert.match(h.text(),/outcome is unconfirmed.*Reconnect/i);
 assert.doesNotMatch(h.text(),/nothing (?:was )?(?:saved|committed)|no (?:data|rows) (?:was |were )?saved/i);
 assert.equal(posts(h).length,1);assert.deepEqual(JSON.parse(posts(h)[0].options.body),{stage:'attacks'});
 assert.equal(h.button('Retry attacks only').disabled,true);
});
