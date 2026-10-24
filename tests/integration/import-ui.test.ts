import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../war-ui/helpers/workflow-harness';
import { initialStages } from '../../src/lib/import-job-types';

// The supported UI reconnects to durable jobs; request-bound fetch-attacks/revives
// no longer run in WarReport. These adapters retain partial-result, scoped retry,
// cooldown and unknown-outcome assertions at the actual ImportJobsPanel boundary.
async function fixture(attack: Record<string,unknown>, revive: Record<string,unknown>) {
  const h=harness({importOnly:true});
  const stages=initialStages(10,1000);
  const job={id:'synthetic-job',factionId:55523,from:10,to:100,status:'failed',createdAt:1000,updatedAt:1000,partial:true,cancelRequested:false,
    stages:{attacks:{...stages.attacks,...attack},revives:{...stages.revives,...revive}}};
  await h.flush(); h.job(job); await h.click('Check progress'); return {...h,job};
}
const completed={status:'completed',pages:1,rows:6,inserted:4,duplicates:2,checkpoint:null};
const failed={status:'failed',pages:1,rows:4,inserted:1,duplicates:3,checkpoint:30,error:'Torn rate limit reached; retry this stage after cooldown'};
const posts=(h:Awaited<ReturnType<typeof fixture>>)=>h.http.filter(request=>request.options?.method==='POST');

test('revive failure retains completed attacks and displays scoped revive recovery/cooldown',async()=>{
 const h=await fixture(completed,failed);await h.flush();
 assert.match(h.text(),/Attacks: Ready/);
 assert.match(h.text(),/Revives: Needs retry/);
 assert.match(h.text(),/Try again later/);assert.match(h.text(),/Some data is ready/);
 assert.doesNotMatch(h.text(),/persisted|duplicates|rows seen|synthetic-job|55523/);
 await h.click('Retry revives');
 assert.equal(posts(h).length,1);assert.equal(posts(h)[0].endpoint,'/api/war/import-jobs/synthetic-job/retry');
 assert.deepEqual(JSON.parse(posts(h)[0].options.body),{stage:'revives'});
 assert.equal(h.job.stages.attacks.inserted,4);assert.equal(h.job.stages.attacks.status,'completed');
});
test('partial attack failure keeps saved work and never retries revives',async()=>{
 const h=await fixture(failed,{status:'pending'});await h.flush();
 assert.match(h.text(),/Attacks: Needs retry/);
 assert.match(h.text(),/Revives: Waiting/);assert.match(h.text(),/Try again later/);
 await h.click('Retry attacks');
 assert.equal(posts(h).length,1);assert.deepEqual(JSON.parse(posts(h)[0].options.body),{stage:'attacks'});
 assert.equal(h.job.stages.revives.status,'pending');
});
test('unacknowledged revive retry keeps successful attacks and does not fabricate persisted revive counts',async()=>{
 const h=await fixture(completed,failed);await h.flush();h.failImport();await h.click('Retry revives');
 assert.match(h.text(),/Attacks: Ready/);
 assert.match(h.text(),/Could not confirm the import.*Check progress/i);
 assert.equal(h.job.stages.revives.inserted,1);assert.match(h.text(),/Revives: Needs retry/);
 assert.equal(h.button('Retry revives').disabled,true);
});
test('failed acknowledgement retains confirmed counts and requires reconnect without claiming no commit',async()=>{
 const h=await fixture({...failed,inserted:0,duplicates:0,rows:2,error:'Import page could not be processed; committed pages are retained'},{status:'pending'});
 await h.flush();h.failImport();await h.click('Retry attacks');
 assert.match(h.text(),/Attacks: Needs retry/);
 assert.match(h.text(),/Some data is ready/);assert.match(h.text(),/Could not confirm the import.*Check progress/i);
 assert.doesNotMatch(h.text(),/nothing (?:was )?(?:saved|committed)|no (?:data|rows) (?:was |were )?saved/i);
 assert.equal(posts(h).length,1);assert.deepEqual(JSON.parse(posts(h)[0].options.body),{stage:'attacks'});
 assert.equal(h.button('Retry attacks').disabled,true);
});
