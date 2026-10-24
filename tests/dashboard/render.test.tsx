import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { DashboardStatus } from '../../src/components/dashboard/DashboardStatus';
const common = { source: 'Torn v2 faction/55523/members', updatedAt: null, counts: null, retryAt: null };
test('status explicitly distinguishes permission/reconnect/unavailable/loading and real zeros', () => {
  for (const [state, phrase] of [['permission', 'Permission required'], ['reconnect', 'Reconnect Torn'], ['unavailable', 'Unavailable']] as const) {
    const html = renderToStaticMarkup(<DashboardStatus roster={{ ...common, state }} now={1800000000000} />);
    assert.ok(html.includes(phrase)); assert.ok(!html.includes('>0<'));
  }
  const loading = renderToStaticMarkup(<DashboardStatus roster={null} now={1800000000000} />);
  assert.match(loading, /Loading roster/);
  const zero = renderToStaticMarkup(<DashboardStatus roster={{ ...common, state: 'fresh', updatedAt: 1800000000000, counts: { members: 0, online: 0, hospitalized: 0 } }} now={1800000000001} />);
  assert.match(zero, /Up to date/); assert.equal((zero.match(/>0</g) || []).length, 3); assert.match(zero, /TCT/);
});
