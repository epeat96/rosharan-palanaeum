import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './helpers/workflow-harness';
test('members request only saved history and see saved charts, payouts and accolades',async()=>{
 const h=harness({canManage:false});await h.flush();
 assert.doesNotMatch(h.text(),/Select a war or UTC range|Import data if needed|Load Report|Raw Data|Danger zone/);
 assert.equal(h.http.some(r=>r.endpoint.includes('import-jobs')||r.endpoint.includes('get-war-times')||r.endpoint.includes('raw-events')),false);
 await h.click('A');assert.match(h.text(),/Viewing: A|Payout Distribution/);assert.match(h.text(),/Same member: \$10/);
 assert.doesNotMatch(h.text(),/Accept Payout|Open payment|Confirm paid|Archive A/);assert.equal(h.links().length,0);
});
test('trusted legacy metadata hides every mutation even with no payout and eligible enabled rows',async()=>{
 const h=harness();h.reports.A.trust='legacy-unverified';h.draft();await h.flush();await h.click('A');
 assert.doesNotMatch(h.text(),/Accept Payout|Recalculate|Reset|Generate updated version/);
 assert.equal(h.links().length,0);assert.match(h.text(),/read-only/i);
});
test('same-account downgrade clears live state and stale live handler cannot issue another request',async()=>{
 const h=harness();await h.flush();await h.click('Load Report');const stale=h.button('Load Report').onClick;
 h.capability(false);h.publishSession();await h.flush();const count=h.http.length;
 await stale();await h.flush();assert.equal(h.http.length,count);
 assert.doesNotMatch(h.text(),/Viewing Live Data|Load Report|Raw Data/);
});
test('downgrade discards pending live response and blocks a captured payout confirmation',async()=>{
 const h=harness();await h.flush();await h.click('A');const confirm=h.button('Confirm paid').onClick;
 await h.click('Load Report');const endpoint=h.http.find(r=>r.endpoint.startsWith('/api/war/report?')).endpoint;
 const release=h.holdJSON(`GET ${endpoint}`);const pending=h.button('Load Report').onClick();h.render();await h.flush();
 h.capability(false);h.publishSession();await h.flush();
 await confirm();release();await pending;await h.flush();
 assert.equal(h.requests.length,0);assert.doesNotMatch(h.text(),/Viewing Live Data|Load Report|Raw Data/);
});
