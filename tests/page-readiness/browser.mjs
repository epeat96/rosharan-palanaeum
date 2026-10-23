import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const base = process.env.READINESS_URL;
if (!base) throw new Error('Use run-browser.mjs for an isolated server');
const prefix = new URL(base).pathname.replace(/\/$/, '');
const evidence = resolve(process.env.READINESS_EVIDENCE || 'release-evidence/page-readiness');
mkdirSync(evidence, { recursive: true });
const session = { id: 999, name: 'Archive fixture', factionId: 55523, position: 'Leader', hasCredential: true, can_edit_guides: true, can_manage_reports: true, can_manage_payouts: true, can_manage_permissions: true };
const metadata = { id: '10000000-0000-4000-8000-000000000001', name: 'Field operation', revision: 1, created_at: 1792713600, updated_at: 1792713600, archived_at: null, war_result: 'victory' };
const report = { snapshotToken: 'synthetic', snapshotId: 'synthetic', warResult: 'victory', report: metadata,
  provenance: { version: 1, from: 1792713600, to: 1792799999, warId: null, outcome: 'victory', factionId: 55523, trust: 'verified' },
  meta: { ourFactionId: 55523, opposingFactionName: 'Fixture opposition', factionMeanValidScore: 0, totalDefensiveHosps: 0, totalDefensiveRevives: 0, totalOffensiveRevives: 0 },
  attacks: { total: 0, totalValid: 0, totalInvalid: 0, inside: 0, validOutside: 0, invalidOutside: 0, uniqueAttackers: 0, members: [] },
  revives: { total: 0, successful: 0, failed: 0, uniqueRevivers: 0, members: [] } };
const dashboard = { faction: { id: 55523, name: 'Rosharan Alliance' }, roster: { state: 'fresh', source: 'synthetic fixture', updatedAt: Date.now(), retryAt: null, counts: { members: 12, online: 4, hospitalized: 2 } }, library: { state: 'ready', reports: [{ id: metadata.id, name: metadata.name, createdAt: 1792713600000, updatedAt: 1792713600000 }], guides: [{ slug: 'field-manual', title: 'Field manual', updatedAt: 1792713600000 }] } };
export const pages = [ ['login', '/login'], ['library', '/'], ['reading', '/guides/field-manual'], ['new', '/guides/new'], ['edit', '/guides/field-manual/edit'], ['dashboard', '/tools/dashboard'], ['war', '/war'], ['war-deep', `/war?reportId=${metadata.id}`], ['accolades', `/war/accolades?reportId=${metadata.id}`], ['roster', '/roster'], ['admin', '/admin'] ];
if (process.env.READINESS_DEV_ROUTE === '1') pages.push(['dev', '/dev/roles']);
const browser = await chromium.launch();
const manifest = [];
async function fixture(width, control = {}) {
  const context = await browser.newContext({ viewport: { width, height: width === 1440 ? 1000 : 844 } });
  await context.addInitScript(key => localStorage.setItem(key, 'off'), `rosharan-effects:v1:${prefix || '/'}`);
  const page = await context.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (control.fontWait && url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: `@font-face { font-family: ReadinessFixture; src: url('${new URL(base).origin}${prefix}/fixture-font.ttf') format('truetype'); font-display: block; } * { font-family: ReadinessFixture !important; }` });
    if (url.origin !== new URL(base).origin) return route.abort();
    if (url.pathname === `${prefix}/fixture-font.ttf`) {
      control.seen?.add('font'); await control.fontWait;
      if (control.fontFail) return route.abort();
      return route.fulfill({ contentType: 'font/ttf', body: readFileSync(new URL('../../node_modules/playwright-core/lib/vite/recorder/assets/codicon-DCmgc-ay.ttf', import.meta.url)) });
    }
    if (control.assetWait && url.pathname.endsWith('.webp')) {
      control.seen?.add('scene'); await control.assetWait;
      if (control.assetFail) return route.abort();
    }
    if (control.moduleWait && control.moduleMatch?.(url.pathname)) await control.moduleWait;
    if (control.blockModule?.(url.pathname)) return route.abort();
    if (!url.pathname.startsWith(`${prefix}/api/`)) return route.continue();
    control.seen?.add(url.pathname.slice(prefix.length));
    assert.equal(route.request().method(), 'GET', 'Readiness checks must never mutate');
    const path = url.pathname.slice(prefix.length);
    if (control.wait && control.match?.(path)) await control.wait;
    if (control.fail?.(path)) return route.fulfill({ status: 503, json: { error: 'Synthetic temporary failure' } });
    let json;
    if (path === '/api/users/me') json = session;
    else if (path === '/api/dashboard') json = dashboard;
    else if (/\/api\/torn\/faction\/\d+\/members/.test(path)) {
      const id = Number(path.split('/')[4]);
      json = { members: [0,1,2].map((n) => ({ id: id + n, name: `Archive member ${id + n}`, level: 50, days_in_faction: 120, position: n ? 'Knight' : 'Leader', status: { state: n === 2 ? 'Hospital' : 'Okay', description: n === 2 ? 'Recovering' : 'Ready', color: n === 2 ? 'red' : 'green' }, last_action: { status: n ? 'Offline' : 'Online', relative: 'Just now', timestamp: 1792713600 }, is_on_wall: false, is_in_oc: false, is_revivable: true, has_early_discharge: false })) };
    } else if (path === '/api/admin/users') json = [{ id: 55523, can_edit_guides: true }];
    else if (path === '/api/war/reports') json = [metadata];
    else if (path === '/api/war/import-jobs') json = { ok: true, jobs: [] };
    else if (path.startsWith('/api/war/reports/id/')) json = report;
    else throw new Error(`Unexpected API request: ${path}`);
    return route.fulfill({ json });
  });
  return { context, page, errors };
}
try {
  for (const width of [1440, 390]) {
    const { context, page, errors } = await fixture(width);
    for (const [kind, path] of pages) {
      const response = await page.goto(`${base.replace(/\/$/, '')}${path}`, { timeout: 15000 });
      assert.equal(response.status(), 200, `${path}: page response`);
      if (process.env.READINESS_CHECKS === '1') assert.equal(await page.locator('[data-page-loading]').count(), 1, 'Actual shell registers the page gate');
      await page.waitForFunction(() => [...document.querySelectorAll('astro-island')].every(el => !el.hasAttribute('ssr')));
      // Explicit UI/data conditions, never network-idle or a capture delay.
      if (kind === 'login') await page.waitForFunction(() => document.querySelector('#auth-verify-btn')?.textContent === 'Verify & Enter');
      else await page.getByText('Archive fixture', { exact: true }).first().waitFor();
      if (kind === 'dashboard') await page.getByRole('heading', { name: 'Rosharan Alliance', exact: true }).waitFor();
      if (kind === 'roster' || kind === 'admin') await page.getByText('Archive member 55523', { exact: false }).filter({ visible: true }).first().waitFor();
      if (kind === 'new' || kind === 'edit') await page.locator('#guide-title:not(:disabled)').waitFor();
      if (kind.startsWith('war')) await page.getByRole('button', { name: 'Open Field operation', exact: true, includeHidden:true }).waitFor({state:'attached'});
      if (kind === 'war-deep') await page.getByRole('region', { name: 'Loaded report', exact: true }).waitFor();
      if (await page.locator('[data-page-loading]').count()) await page.waitForFunction(() => document.querySelector('[data-page-loading]')?.getAttribute('data-state') === 'ready');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${kind} ${width}: overflow`);
      const file = `${prefix ? 'subpath' : 'root'}-${kind}-${width}-loaded.png`;
      await page.screenshot({ path: resolve(evidence, file), fullPage: true });
      manifest.push({ kind, width, state: 'loaded', path: resolve(evidence, file) });
      console.log('captured', file);
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
  if (process.env.READINESS_CHECKS === '1') {
    // Every route stays behind its semantic skeleton while its finite initial
    // session/hydration work is delayed, at both reference breakpoints.
    for (const width of [1440, 390]) for (const [kind, path] of pages) {
      let release;
      const wait = new Promise(resolve => { release = resolve; });
      const control = kind === 'login' ? { moduleWait: wait, moduleMatch: path => path.includes('/AuthGate.tsx') } : { wait, match: path => path === '/api/users/me' };
      const { context, page, errors } = await fixture(width, control);
      try {
        await page.goto(`${base.replace(/\/$/, '')}${path}`);
        await page.locator('[data-page-loading][data-state="loading"]').waitFor();
        assert.equal(await page.locator('[data-page-content]').isVisible(), false, `${kind}: finite work still pending`);
        assert.equal(await page.locator('[data-page-placeholder]').isVisible(), true);
        await page.getByRole('switch').waitFor();
        assert.equal(await page.getByRole('switch').isEnabled(), true, 'Effects remains accessible while loading');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        const file = `${prefix ? 'subpath' : 'root'}-${kind}-${width}-skeleton.png`;
        await page.screenshot({ path: resolve(evidence, file), fullPage: true });
        manifest.push({ kind, width, state: 'skeleton', path: resolve(evidence, file) });
        release();
        await page.waitForFunction(() => document.querySelector('[data-page-loading]')?.getAttribute('data-state') === 'ready');
        assert.equal(await page.locator('[data-page-content]').isVisible(), true);
        assert.deepEqual(errors, []);
      } finally { release(); await context.close(); }
    }
    console.log('PASS delayed hydration/session for every route and breakpoint');
    // Background viewing remains usable while the page is waiting, and settling
    // that work must not reveal chrome until the user restores the interface.
    {
      let release; const wait = new Promise(resolve => { release = resolve; });
      const { context, page, errors } = await fixture(390, { wait, match: p => p === '/api/users/me' });
      try {
        await page.goto(`${base.replace(/\/$/, '')}/tools/dashboard`);
        await page.locator('.effects-experience[data-effects-ready="true"]').waitFor();
        const eye = page.getByRole('button', { name: 'View background', exact: true });
        await eye.click();
        assert.equal(await page.locator('html').getAttribute('data-background-view'), 'on');
        assert.equal(await page.locator('[data-page-placeholder]').isVisible(), false);
        assert.equal(await page.locator('.app-content').evaluate(el => el.inert), true);
        assert.equal(await page.getByRole('button', { name: 'Restore interface', exact: true }).isVisible(), true);
        release();
        await page.locator('[data-page-loading][data-state="ready"]').waitFor({ state: 'attached' });
        assert.equal(await page.locator('[data-page-content]').isVisible(), false);
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('html').getAttribute('data-background-view'), null);
        assert.equal(await page.locator('[data-page-content]').isVisible(), true);
        assert.equal(await eye.evaluate(el => el === document.activeElement), true);
        assert.deepEqual(errors, []);
      } finally { release(); await context.close(); }
    }
    console.log('PASS background viewing while startup settles and Escape focus restoration');
    for (const resource of ['scene', 'font']) for (const fail of [false, true]) {
      let release; const wait = new Promise(resolve => { release = resolve; });
      const seen = new Set();
      const control = resource === 'scene' ? { assetWait: wait, assetFail: fail, seen } : { fontWait: wait, fontFail: fail, seen };
      const { context, page } = await fixture(390, control);
      try {
        await page.goto(`${base.replace(/\/$/, '')}/tools/dashboard`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => document.archiveReadyKeys?.has('dashboard'));
        assert.equal(seen.has(resource), true, `${resource}: request started`);
        assert.equal(await page.locator('[data-page-content]').isVisible(), false, `${resource}: critical asset participates after data settled`);
        release();
        await page.locator('[data-page-loading][data-state="ready"]').waitFor();
        assert.equal(await page.locator('[data-page-content]').isVisible(), true);
      } finally { release(); await context.close(); }
    }
    console.log('PASS delayed and failing critical scene/fonts settle independently of data');
    // Independent initial roster requests start together, partial data and errors
    // remain behind one gate until the final faction settles.
    {
      let release; const wait = new Promise(resolve => { release = resolve; });
      const seen = new Set();
      const { context, page } = await fixture(390, { seen, wait, match: p => p.includes('/56416/'), fail: p => p.includes('/53765/') });
      try {
        await page.goto(`${base.replace(/\/$/, '')}/roster`);
        await page.waitForFunction(() => document.archiveReadyKeys?.has('session'));
        await page.waitForFunction(() => document.querySelectorAll('astro-island[ssr]').length === 0);
        assert.equal(seen.has('/api/torn/faction/55523/members'), true);
        assert.equal(seen.has('/api/torn/faction/53765/members'), true);
        assert.equal(seen.has('/api/torn/faction/56416/members'), true);
        assert.equal(await page.locator('[data-page-content]').isVisible(), false);
        release();
        await page.locator('[data-page-loading][data-state="ready"]').waitFor();
        await page.getByRole('button', { name: 'Retry Rosharan Vanguard roster' }).waitFor();
      } finally { release(); await context.close(); }
    }
    console.log('PASS independent roster batch and recoverable partial failure');
    for (const [name, path, endpoint, errorText] of [
      ['dashboard', '/tools/dashboard', '/api/dashboard', 'Dashboard unavailable. Check your connection and retry.'],
      ['history', '/war', '/api/war/reports', 'Saved reports could not be loaded.'],
      ['permissions', '/admin', '/api/admin/users', 'Last known permissions are shown; recheck permissions before editing.'],
      ['source', `/war?reportId=${metadata.id}`, `/api/war/reports/id/${metadata.id}`, 'Error loading saved report:'],
      ['imports', '/war', '/api/war/import-jobs', 'Import history unavailable. Reconnect before starting an import.'],
    ]) {
      let release; const wait = new Promise(resolve => { release = resolve; });
      const { context, page } = await fixture(390, { wait, match: p => p === endpoint, fail: p => p === endpoint });
      try {
        await page.goto(`${base.replace(/\/$/, '')}${path}`);
        await page.waitForFunction(() => document.archiveReadyKeys?.has('session'));
        assert.equal(await page.locator('[data-page-content]').isVisible(), false, `${name}: data request participates after session settled`);
        release();
        await page.locator('[data-page-loading][data-state="ready"]').waitFor();
        await page.getByText(errorText, { exact: false }).first().waitFor();
      } finally { release(); await context.close(); }
    }
    console.log('PASS delayed failures reveal dashboard/history/permissions/deep-link/import recovery');
    for (const path of ['/tools/dashboard', '/war', '/guides/new']) {
      const { context, page } = await fixture(390, { fail: p => p === '/api/users/me' });
      try {
        await page.goto(`${base.replace(/\/$/, '')}${path}`);
        await page.locator('[data-page-loading][data-state="ready"]').waitFor();
        assert.equal(await page.locator('[data-page-content]').isVisible(), true);
        assert.ok(await page.getByRole('alert').count() > 0);
      } finally { await context.close(); }
    }
    console.log('PASS session failure settles dependent islands');
    // Motion is solely the shared preference attribute plus reduced-motion.
    {
      let release; const wait = new Promise(resolve => { release = resolve; });
      const { context, page } = await fixture(390, { wait, match: p => p === '/api/users/me' });
      try {
        await page.goto(base);
        const skeleton = page.locator('.page-skeleton');
        assert.equal(await skeleton.evaluate(el => getComputedStyle(el).animationName), 'none');
        await page.getByRole('switch').click();
        await page.waitForFunction(() => document.documentElement.dataset.effectsMotion === 'on');
        assert.equal(await skeleton.evaluate(el => getComputedStyle(el).animationName), 'archive-skeleton-breathe');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        assert.equal(await skeleton.evaluate(el => getComputedStyle(el).animationName), 'none');
        await page.getByRole('button', { name: 'Show available content' }).click();
        assert.equal(await page.locator('[data-page-loading]').getAttribute('data-state'), 'recovered');
        assert.equal(await page.locator('[data-page-content]').isVisible(), true);
      } finally { release(); await context.close(); }
    }
    console.log('PASS effects/reduced-motion and manual stalled-load recovery');
    // Later actions never reopen initial readiness, and a late response from a
    // document being left cannot settle or inject data into its successor.
    {
      const control = {};
      const { context, page } = await fixture(390, control);
      let release; const wait = new Promise(resolve => { release = resolve; });
      try {
        await page.goto(`${base.replace(/\/$/, '')}/tools/dashboard`);
        await page.locator('[data-page-loading][data-state="ready"]').waitFor();
        control.wait = wait; control.match = p => p === '/api/dashboard';
        await page.getByRole('button', { name: 'Refresh dashboard', exact: true }).click();
        await page.getByRole('button', { name: 'Refreshing…', exact: true }).waitFor();
        assert.equal(await page.locator('[data-page-content]').isVisible(), true);
        assert.equal(await page.locator('[data-page-placeholder]').isVisible(), false);
        await page.goto(`${base.replace(/\/$/, '')}/guides/field-manual`);
        release();
        await page.locator('[data-page-loading][data-state="ready"]').waitFor();
        assert.equal(await page.getByRole('heading', { name: 'Field manual', exact: true }).isVisible(), true);
        assert.equal(await page.locator('[data-dashboard]').count(), 0);
      } finally { release(); await context.close(); }
    }
    console.log('PASS later actions excluded and navigation abort cannot attach stale data');
    // The standalone prepaint recovery survives a failed controller/island bundle.
    {
      const { context, page } = await fixture(390, { blockModule: p => p.includes('/AuthGate.tsx') });
      try {
        await page.clock.install();
        await page.goto(`${base.replace(/\/$/, '')}/login`);
        assert.equal(await page.locator('[data-page-content]').isVisible(), false);
        await page.clock.runFor(15001);
        assert.equal(await page.locator('[data-page-content]').isVisible(), true);
        assert.equal(await page.locator('[data-page-loading]').getAttribute('data-state'), 'recovered');
        assert.equal(await page.getByRole('link', { name: 'Reload page', exact: true }).isVisible(), true, 'A stalled load offers an actionable retry');
      } finally { await context.close(); }
    }
    console.log('PASS bounded recovery after blocked hydration module');
    {
      const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      try {
        await page.goto(base);
        assert.equal(await page.getByRole('heading', { name: 'Info & Guides', exact: true }).isVisible(), true);
        assert.equal(await page.locator('#guide-query').isVisible(), true);
        assert.equal(await page.locator('[data-page-placeholder]').isVisible(), false);
        await page.goto(`${base.replace(/\/$/, '')}/guides/field-manual`);
        assert.equal(await page.getByRole('heading', { name: 'Field manual', exact: true }).isVisible(), true);
        await page.goto(`${base.replace(/\/$/, '')}/login`);
        assert.equal(await page.getByLabel('Torn API key', { exact: true }).isVisible(), true);
      } finally { await context.close(); }
    }
    console.log('PASS no-JavaScript SSR library/reading/sign-in availability');
  }

} finally {
  writeFileSync(resolve(evidence, `${prefix ? 'subpath' : 'root'}-manifest.json`), JSON.stringify(manifest, null, 2));
  await browser.close();
}
