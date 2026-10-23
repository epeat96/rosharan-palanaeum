import test from 'node:test';
import assert from 'node:assert/strict';
import { IMPORT_POLL_INTERVAL_MS } from '../../src/lib/import-pacing';
import { workerTraffic, normalTraffic, assertBudget } from '../helpers/import-budget-traffic';

test('sustained import leaves room for fresh progress, shell, actions and credential refresh in every sliding minute', async (t) => {
 const {requests,now,commits,proofs,credentialReads}=await workerTraffic();
 assert.equal(commits,110);assert.equal(proofs,220);assert.equal(credentialReads,220);
 assert.ok(now>=300_000,'exercise multiple full minutes and the attacks/revives boundary');
 for(let at=IMPORT_POLL_INTERVAL_MS;at<=now;at+=IMPORT_POLL_INTERVAL_MS)requests.push({at,kind:'progress proof'});
 const max=assertBudget([...requests,...normalTraffic(now)]);
 t.diagnostic(`maximum ${max} requests/sliding minute over ${now}ms, including the stage boundary`);
 assert.ok(max<=50,`reserve at least 10 requests/minute beyond modeled activity; observed ${max}`);
});
