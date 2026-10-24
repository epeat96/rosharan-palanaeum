import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './helpers/workflow-harness';
import { initialStages } from '../../src/lib/import-job-types';
const running = () => ({id:'active',factionId:55523,from:10,to:100,status:'running',createdAt:1000,updatedAt:1000,partial:false,cancelRequested:false,stages:initialStages(10,1000)});

test('active imports reconnect and keep polling after focus verification', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const h=harness();await h.flush();h.job(running());await h.click('Check progress');
  const polls=()=>h.http.filter(r=>r.endpoint==='/api/war/import-jobs/active').length;
  const release=h.holdJSON('GET /api/users/me');h.focus();await h.flush();
  assert.equal(h.button('Stop loading').disabled,true);
  t.mock.timers.tick(10000);await h.flush();
  const before=polls();release();await h.flush();
  t.mock.timers.tick(10000);await h.flush();
  assert.ok(polls()>before,'polling resumes after verification');
  assert.equal(h.button('Stop loading').disabled,false);
  assert.match(h.text(),/Data is still loading\. This report may be missing some hits or revives\./);
  h.unmount();
});

test('an import acknowledgement during focus cannot leave the controls locked or permit a duplicate start',async()=>{
  const h=harness();await h.flush();h.job(running());
  const releaseStart=h.holdJSON('POST /api/war/import-jobs');
  const started=h.button('Get war data').onClick();await h.flush();
  const releasePermissions=h.holdJSON('GET /api/users/me');h.focus();await h.flush();
  releaseStart();await started;await h.flush();releasePermissions();await h.flush();
  assert.equal(h.button('Check progress').disabled,false);
  assert.equal(h.button('Get war data').disabled,true,'reconnect discovers the active job');
  assert.equal(h.button('Stop loading').disabled,false);
  assert.match(h.text(),/Loading war data/);
  assert.equal(h.http.filter(r=>r.endpoint==='/api/war/import-jobs'&&r.options?.method==='POST').length,1);
  h.unmount();
});

test('raw data removal fences captured handlers synchronously and ignores replies from an old access check',async()=>{
  const h=harness();await h.flush();await h.click('Preview data removal');
  h.find('input',n=>n.props.autoComplete==='off').onChange({target:{value:'DELETE'}});h.render();
  const stale=h.button('Remove previewed data').onClick;
  const release=h.holdJSON('GET /api/users/me');h.focus(false);
  const writes=()=>h.http.filter(r=>r.endpoint==='/api/war/clear'&&JSON.parse(r.options.body).action==='clear').length;
  await stale();await h.flush();assert.equal(writes(),0);
  release();await h.flush();
  const reply=h.holdJSON('POST /api/war/clear');const clearing=h.button('Remove previewed data').onClick();await h.flush();
  const verification=h.holdJSON('GET /api/users/me');h.focus();await h.flush();reply();await clearing;await h.flush();
  assert.doesNotMatch(h.text(),/War data removed|Removed 2 attacks/,'old response cannot publish success');
  verification();await h.flush();assert.equal(h.button('Preview data removal').disabled,false);
  h.unmount();
});

test('focus reconnect cannot unlock a sent import before its acknowledgement settles',async()=>{
  const h=harness();await h.flush();
  const releaseStart=h.holdJSON('POST /api/war/import-jobs');
  const starting=h.button('Get war data').onClick();await h.flush();
  h.focus();await h.flush();
  assert.equal(h.button('Please wait…').disabled,true);
  // A server read can finish before the earlier write commits; it must not unlock a duplicate start.
  const count=()=>h.http.filter(r=>r.endpoint==='/api/war/import-jobs'&&r.options?.method==='POST').length;
  await h.button('Please wait…').onClick();await h.flush();assert.equal(count(),1);
  h.job(running());releaseStart();await starting;await h.flush();
  assert.equal(h.button('Check progress').disabled,false);
  assert.equal(h.button('Stop loading').disabled,false);
  assert.match(h.text(),/Loading war data/);
  h.unmount();
});

test('a discarded raw removal preview stays invalid after a source round trip',async()=>{
  const h=harness();await h.flush();await h.click('Preview data removal');
  h.find('input',n=>n.props.autoComplete==='off').onChange({target:{value:'DELETE'}});h.render();
  const stale=h.button('Remove previewed data').onClick;
  h.input('war-controls-war-id','46631');h.input('war-controls-war-id','');
  await stale();await h.flush();
  assert.equal(h.http.filter(r=>r.endpoint==='/api/war/clear'&&JSON.parse(r.options.body).action==='clear').length,0);
  h.unmount();
});

test('captured import source handlers cannot load a source that the user has changed',async()=>{
  const h=harness();await h.flush();
  const stale=h.button('Get war data').onClick;
  h.input('war-controls-war-id','46631');await stale();await h.flush();
  assert.equal(h.http.filter(r=>r.endpoint==='/api/war/import-jobs'&&r.options?.method==='POST').length,0);
  assert.equal(h.button('Check progress').disabled,false);
  h.unmount();
});
