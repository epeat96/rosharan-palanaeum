import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dashboardRosterView, fetchDashboard } from '../../src/lib/dashboard-client';
import type { DashboardRoster } from '../../src/lib/dashboard-types';
const roster: DashboardRoster = { state: 'fresh', source: 'fixture', counts: { members: 0, online: 0, hospitalized: 0 }, updatedAt: 1_800_000_000_000, retryAt: 1_800_000_060_000 };
test('fresh zero becomes visibly stale with wall time and expires after maximum retention', () => {
  assert.equal(dashboardRosterView(roster, 1_800_000_000_001).state, 'fresh');
  assert.equal(dashboardRosterView(roster, 1_800_000_060_001).state, 'stale');
  assert.equal(dashboardRosterView(roster, 1_800_000_900_001).counts, null);
  assert.equal(dashboardRosterView({ ...roster, state: 'permission', counts: null }, 1_800_000_000_001).state, 'permission');
});
test('client requests are base-aware, cookie-only and malformed/error responses remain errors', async () => {
  await assert.rejects(() => fetchDashboard('/palanaeum/', async (url, options) => {
    assert.equal(url, '/palanaeum/api/dashboard'); assert.equal(options?.credentials, 'same-origin');
    assert.equal(options?.headers, undefined); return Response.json({ nope: true });
  }), /Cannot load the dashboard/);
  await assert.rejects(() => fetchDashboard('/', async () => new Response('denied', { status: 401 })), error => (error as any).status === 401);
});
