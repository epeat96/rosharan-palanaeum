import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './helpers/workflow-harness';
test('members request only saved history and see saved charts, payouts and accolades',async()=>{
 const h=harness({canManage:false});await h.flush();
 assert.doesNotMatch(h.text(),/Select a war or UTC range|Import data if needed|View report|Attack and revive details|Danger zone/);
 assert.equal(h.http.some(r=>r.endpoint.includes('import-jobs')||r.endpoint.includes('get-war-times')||r.endpoint.includes('raw-events')),false);
 await h.click('A');assert.match(h.text(),/Report: A|Member payouts/);assert.match(h.text(),/Same member: \$10/);
 assert.doesNotMatch(h.text(),/Save payouts|Open payment|Confirm paid|Archive A/);assert.equal(h.links().length,0);
});
test('trusted legacy metadata hides every mutation even with no payout and eligible enabled rows',async()=>{
 const h=harness();h.reports.A.trust='legacy-unverified';h.draft();await h.flush();await h.click('A');
 assert.doesNotMatch(h.text(),/Save payouts|Reset amounts|Reset|Update report/);
 assert.equal(h.links().length,0);assert.match(h.text(),/only view/i);
});
test('same-account downgrade clears live state and stale live handler cannot issue another request',async()=>{
 const h=harness();await h.flush();await h.click('View report');const stale=h.button('View report').onClick;
 h.capability(false);h.publishSession();await h.flush();const count=h.http.length;
 await stale();await h.flush();assert.equal(h.http.length,count);
 assert.doesNotMatch(h.text(),/Current report|View report|Attack and revive details/);
});
test('downgrade discards pending live response and blocks a captured payout confirmation',async()=>{
 const h=harness();await h.flush();await h.click('A');const confirm=h.button('Confirm paid').onClick;
 await h.click('View report');const endpoint=h.http.find(r=>r.endpoint.startsWith('/api/war/report?')).endpoint;
 const release=h.holdJSON(`GET ${endpoint}`);const pending=h.button('View report').onClick();h.render();await h.flush();
 h.capability(false);h.publishSession();await h.flush();
 await confirm();release();await pending;await h.flush();
 assert.equal(h.requests.length,0);assert.doesNotMatch(h.text(),/Current report|View report|Attack and revive details/);
});
