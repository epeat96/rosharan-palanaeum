import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeFile } from 'node:fs/promises';
const base = process.env.DASHBOARD_BROWSER_BASE;
const id = '590aa45e-4c63-4e3f-a058-89b3f63053f2';
for (const width of [320, 390]) test(`usable dashboard at ${width}px with blocked storage, states and base-aware actions`, { skip: !base, timeout: 45000 }, async () => {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width, height: 844 } });
  const page = await context.newPage();
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await context.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked storage'); } }); });
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let phase = 'zero', calls = 0;
  await context.route('**/*', async route => {
    if (new URL(route.request().url()).origin !== new URL(base!).origin) return route.abort();
    if (route.request().url().includes('/api/users/me') && phase === 'logout') return route.fulfill({ status: 401, json: { error: 'logged out' } });
    if (route.request().url().includes('/api/users/me')) return route.fulfill({ json: { id: 101, name: 'Fixture member', factionId: 55523, position: 'Member', hasCredential: true, can_edit_guides: false, can_manage_reports: false, can_manage_payouts: false, can_manage_permissions: false } });
    if (!route.request().url().includes('/api/dashboard')) return route.continue();
    calls++; assert.equal(route.request().headers()['x-torn-apikey'], undefined);
    if (calls === 1) await gate;
    if (phase === 'unauthorized') return route.fulfill({ status: 401, json: { error: 'expired' } });
    const now = Date.now();
    return route.fulfill({ json: {
      faction: { id: 55523, name: 'Rosharan Alliance' },
      roster: { source: 'Torn v2 faction/55523/members', state: phase === 'zero' ? 'fresh' : phase,
        counts: ['zero', 'stale'].includes(phase) ? { members: 0, online: 0, hospitalized: 0 } : null,
        updatedAt: ['zero', 'stale'].includes(phase) ? now - (phase === 'stale' ? 120000 : 0) : null, retryAt: 0 },
      library: { state: 'ready', reports: [{ id, name: 'Long saved war report with useful faction context', ourFactionId: 53765, ourFactionName: 'Rosharan Vanguard', createdAt: 1800000000, updatedAt: 1800000000000 }], guides: [{ slug: 'war-guide', title: 'War preparation and member handbook', updatedAt: 1800000000000 }] },
    }});
  });
  try {
    await page.goto(base!); await page.getByText('Loading roster', { exact: true }).waitFor();
    release(); await page.getByText('Up to date', { exact: true }).waitFor();
    assert.equal(await page.locator('dd').allTextContents().then(x => x.join(',')), '0,0,0');
    assert.equal(calls, 1);
    const reportEntry = page.locator('.dashboard-links li').filter({ has: page.getByRole('link', { name: /Long saved war report/ }) });
    assert.equal(await reportEntry.getByText('Family faction: Rosharan Vanguard', { exact: true }).count(), 1);
    assert.equal(await page.getByRole('link', { name: /Long saved war report/ }).getAttribute('href'), `/palanaeum/war?reportId=${id}`);
    assert.equal(await page.getByRole('link', { name: /War preparation/ }).getAttribute('href'), '/palanaeum/guides/war-guide');
    const controls = await page.locator('[data-dashboard] a, [data-dashboard] button, [data-dashboard] summary').evaluateAll(elements => elements.filter(e => e.getClientRects().length).map(e => ({ text: e.textContent, height: e.getBoundingClientRect().height })));
    for (const control of controls) assert.ok(control.height >= 44, `${control.text}: ${control.height}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    for (const [state, label] of [['stale', 'Needs refresh'], ['permission', 'Permission required'], ['reconnect', 'Reconnect Torn'], ['unavailable', 'Unavailable']] as const) {
      phase = state; const refresh = page.getByRole('button', { name: 'Refresh dashboard' });
      await refresh.focus(); await page.keyboard.press('Enter');
      await page.getByRole('status').filter({ has: page.locator('strong', { hasText: label }) }).waitFor();
      assert.equal(await page.locator('dd').count(), state === 'stale' ? 3 : 0);
      assert.equal(await page.getByRole('link', { name: 'Open war reports' }).count(), 1);
    }
    await page.getByText('Connection settings', { exact: true }).click();
    const reconnect = page.getByRole('link', { name: 'Reconnect Torn', exact: true });
    assert.ok((await reconnect.getAttribute('href'))!.startsWith('/palanaeum/login?reauth=1&returnTo='));
    assert.ok((await reconnect.boundingBox())!.height >= 44);
    phase = 'unauthorized'; await page.getByRole('button', { name: 'Refresh dashboard' }).click();
    await page.getByRole('alert').waitFor(); assert.equal(await page.getByRole('link', { name: 'Open war reports' }).count(), 0);
    phase = 'zero'; await page.goto(`${base}/?base=root`); await page.getByText('Up to date', { exact: true }).waitFor();
    assert.equal(await page.getByRole('link', { name: /Long saved war report/ }).getAttribute('href'), `/war?reportId=${id}`);
    if (process.env.DASHBOARD_SCREENSHOTS) {
      await page.screenshot({ path: `${process.env.DASHBOARD_SCREENSHOTS}/dashboard-${width}.png`, fullPage: true });
      await writeFile(`${process.env.DASHBOARD_SCREENSHOTS}/metrics-${width}.json`, JSON.stringify({ viewport: { width, height: 844 }, controls, horizontalOverflow: false, apiKeyHeaderAbsent: true, browserStorageBlocked: true, rootAndSubpathLinks: true }, null, 2));
    }
    phase = 'logout';
    await page.evaluate(() => { const channel = new BroadcastChannel('rosharan_session_changed'); channel.postMessage({ reason: 'logout' }); channel.close(); });
    await page.getByRole('link', { name: /Long saved war report/ }).waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
  } finally { release(); await browser.close(); }
});
