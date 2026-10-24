import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../war-ui/helpers/workflow-harness';

test('late archive JSON from a previous account cannot archive or lock the new account report', async () => {
  const h=harness();await h.flush();await h.click('A');await h.click('Archive');
  const release=h.holdJSON('PATCH /api/war/reports/id/A');
  const pending=h.click('Confirm archive');await h.flush();
  h.actor(67890,55523);h.sessionChange('login');await h.flush();await h.click('B');
  assert.equal(h.summary().payoutRequiresReload,false);
  release();await pending;
  assert.equal(h.summary().payoutRequiresReload,false);
  assert.doesNotMatch(h.text(),/Archived, read-only|Report archived\./);
});

test('late archive ACK cannot retarget another report in the same account', async () => {
  const h=harness();await h.flush();await h.click('A');await h.click('Archive');
  const release=h.holdJSON('PATCH /api/war/reports/id/A');
  const pending=h.click('Confirm archive');await h.flush();
  await h.openRevision('B',undefined as any);
  release();await pending;
  assert.equal(h.summary().payoutRequiresReload,false);
  assert.doesNotMatch(h.text(),/Archived, read-only/);
});

test('current archive success locks the matching report; an uncertain response requires reconciliation without claiming failure', async () => {
  for(const unknown of [false,true]){
    const h=harness();await h.flush();await h.click('A');await h.click('Archive');
    if(unknown) h.failArchiveJSON();
    await h.click('Confirm archive');
    assert.equal(h.summary().payoutRequiresReload,true);
    if(unknown){assert.match(h.text(),/Could not confirm the change.*Refresh reports.*open the report again/i);assert.doesNotMatch(h.text(),/Report archived\.|Report was not saved|Report was not archived/i);}
    else assert.match(h.text(),/Report archived\./);
  }
});


test('deferred archive state updater rechecks origin when a new account has reloaded the same report ID',async()=>{
  const h=harness();await h.flush();await h.click('A');await h.click('Archive');
  h.holdNextParentUpdater();await h.click('Confirm archive');
  h.actor(67890,55523);h.sessionChange('login');await h.flush();
  // Another leader restores the same report before the new account opens it.
  h.reports.A.archived_at=null;await h.click('A');
  assert.equal(h.summary().payoutRequiresReload,false);
  h.releaseParentUpdater();await h.flush();
  assert.equal(h.summary().payoutRequiresReload,false);
  assert.doesNotMatch(h.text(),/Archived, read-only/);
});
