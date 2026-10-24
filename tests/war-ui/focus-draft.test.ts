import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './helpers/workflow-harness';

async function draft(live = false) {
  const h = harness(); await h.flush(); h.actor(12345, 53765); h.sessionChange('login'); h.draft(); h.reports.A.meta.ourFactionId = 53765;
  await h.flush(); await h.click(live ? 'Load Report' : 'A');
  const financial = (key: string, value: string) => {
    h.find('input', n => n.props.id?.endsWith(`-${key}`)).onChange({target:{value}}); h.render();
  };
  financial('gross', '1000'); financial('expenses', '100'); financial('raPercent', '10'); financial('factionPercent', '20');
  h.find('input', n => n.props['aria-label'] === 'Receives bonus for Same member').onChange(); h.render();
  h.find('input', n => n.props['aria-label'] === 'Bonus cash for Same member').onChange({target:{value:'7'}}); h.render();
  h.find('input', n => n.props['aria-label'] === 'Earned shares for Same member').onChange({target:{value:'1.75'}}); h.render();
  h.find('input', n => n.props['aria-label'] === 'Amount ($) for Same member').onChange({target:{value:'500'}}); h.render();
  return h;
}
function values(h: Awaited<ReturnType<typeof draft>>) {
  return ['gross','expenses','raPercent','factionPercent'].map(key => h.find('input', n => n.props.id?.endsWith(`-${key}`)).value).concat(
    ['Bonus cash for Same member','Earned shares for Same member','Amount ($) for Same member'].map(label => h.find('input', n => n.props['aria-label'] === label).value),
    h.find('input', n => n.props['aria-label'] === 'Receives bonus for Same member').checked,
  );
}
for (const live of [false, true]) test(`focus preserves every ${live ? 'live' : 'saved'} financial draft field and fences mutations until fresh verification`, async () => {
  const h = await draft(live); const before = values(h); const identity = h.summary().reportIdentity;
  const stale = live ? h.button('Load Report').onClick : h.button('Accept Payout').onClick;
  const release = h.holdJSON('GET /api/users/me'); h.focus(false);
  // Captured handlers are revoked synchronously, before React commits disabled UI.
  const started=h.http.length;await stale();assert.equal(h.http.length,started);
  await h.flush();
  assert.match(h.text(), /Checking report permissions/);
  assert.match(h.text(), live ? /Viewing Live Data/ : /Viewing: A/);
  assert.equal(h.summary().reportIdentity, identity);
  assert.equal(h.summary().canManagePayouts, false);
  assert.deepEqual(values(h), before, 'permission refresh must retain the visible editor');
  assert.equal(h.button('Accept Payout').disabled, true);
  assert.equal(h.button('Raw Data').disabled, true);
  assert.equal(h.find('input', n => n.props.id?.endsWith('-gross')).disabled, true);
  const count = h.http.length; await stale(); await h.flush(); assert.equal(h.http.length, count);
  release(); await h.flush();
  assert.deepEqual(values(h), before);
  // The recovered editor still accepts edits.
  h.find('input', n => n.props.id?.endsWith('-expenses')).onChange({target:{value:'101'}}); h.render();
  assert.equal(values(h)[1], '101');
});

for (const kind of ['account','faction','demotion','503','401','logout','unavailable'] as const) test(`focus/session ${kind} clears loaded data and draft; stale acceptance stays fenced`, async () => {
  const h = await draft(); const stale = h.button('Accept Payout').onClick;
  if (kind === 'account') h.actor(67890,53765);
  if (kind === 'faction') h.actor(12345,55523);
  if (kind === 'demotion') h.capability(false);
  if (kind === '503' || kind === '401') h.permissionsUnavailable(true, Number(kind));
  if (kind === 'logout' || kind === 'unavailable') h.sessionFailure(kind === 'logout' ? 'anonymous' : 'unavailable');
  else h.focus();
  await h.flush(); await stale(); await h.flush();
  assert.doesNotMatch(h.text(), /Viewing: A|Viewing Live Data|Raw Data/);
  assert.equal(h.requests.length,0);
  if (kind === '503' || kind === '401') {
    h.permissionsUnavailable(false); await h.click('Retry permissions');
    assert.doesNotMatch(h.text(), /Viewing: A/);
    await h.click('A'); assert.equal(h.find('input', n => n.props.id?.endsWith('-gross')).value, '');
  }
});
