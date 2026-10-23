import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { generateSnapshot } from '../../src/lib/report-snapshot.ts';

// Run against the disposable war-ui fixture, with every API response intercepted.
const fixture = new URL(process.env.WAR_UI_BASE_URL || 'http://127.0.0.1:4608/');
const base = fixture.pathname.replace(/\/$/, '');
const id = '10000000-0000-4000-8000-000000000001';
const frozenName = 'Historical Family ' + 'W'.repeat(180);
const snapshot = generateSnapshot([], [], {
  factionId: 55523, factionName: frozenName, from: 100, to: 200, warId: null,
  outcome: 'unknown', outcomeSource: 'unspecified', generatedAt: 200, rosterAt: 200,
  roster: [], coverage: { status: 'unknown', attacks: 0, revives: 0 },
});
snapshot.meta.opposingFactionName = 'Historical Opponent';
const entry = { id, name: 'Frozen war', revision: 1, created_at: 200, updated_at: 200,
  archived_at: null, war_result: 'unknown', ...snapshot.meta };
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== fixture.origin) return route.abort();
    if (!url.pathname.includes('/api/')) return route.continue();
    const path = url.pathname.slice(base.length);
    let data;
    if (path === '/api/users/me') data = { id: 99, factionId: 55523, factionName: 'Current renamed family', can_manage_reports: false };
    else if (path === '/api/war/import-jobs') data = { ok: true, jobs: [] };
    else if (path === '/api/war/reports') data = [entry,
      { ...entry, id: '10000000-0000-4000-8000-000000000002', name: 'Legacy war', ourFactionId: 53765, ourFactionName: null },
      { ...entry, id: '10000000-0000-4000-8000-000000000003', name: 'Unknown war', ourFactionId: null, ourFactionName: null, opposingFactionName: null }];
    else if (path === `/api/war/reports/id/${id}`) data = { ...snapshot, report: entry };
    else throw new Error(`Unexpected fixture API request: ${path}`);
    return route.fulfill({ status: 200, json: data });
  });
  await page.goto(fixture.href);
  const history = page.getByRole('region', { name: 'Saved report history' });
  await history.getByText(`${frozenName} [55523]`, { exact: true }).waitFor();
  await history.getByText('Faction [53765]', { exact: true }).waitFor();
  await history.getByText('Unknown faction', { exact: true }).waitFor();
  await history.getByText('Unknown opponent', { exact: true }).waitFor();
  await history.getByRole('button', { name: 'Open Frozen war', exact: true }).click();
  const overview = page.getByRole('region', { name: 'Report factions', exact: true });
  await overview.getByText(`${frozenName} [55523]`, { exact: true }).waitFor();
  assert.ok((await overview.innerText()).includes('Historical Opponent'));
  assert.ok(!(await page.locator('body').innerText()).includes('Current renamed family'));
  mkdirSync('release-evidence/saved-report-family', { recursive: true });
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await overview.screenshot({ path: `release-evidence/saved-report-family/overview-${width}.png` });
    await history.screenshot({ path: `release-evidence/saved-report-family/history-${width}.png` });
  }
  assert.deepEqual(errors, []);
  console.log('Family faction overview/history: saved name + ID, legacy ID, unknowns, 320/1280px wrapping, no browser errors.');
} finally {
  await browser.close();
}
