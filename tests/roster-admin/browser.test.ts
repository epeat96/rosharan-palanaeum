import assert from 'node:assert/strict';
import { test } from 'node:test';

// Opt in with BROWSER_BASE_URL pointing to tests/contracts/roster-fixture.
// This renders the real components without inventing authenticated server sessions.
// The dependencies stream supplies Playwright; PLAYWRIGHT_MODULE can point to its installed module.
const base = process.env.BROWSER_BASE_URL;
const playwrightModule = process.env.PLAYWRIGHT_MODULE || 'playwright';
const members = [
  { id: 100, name: 'Kaladin', level: 50, position: 'Knight', days_in_faction: 20,
    status: { state: 'Okay', description: 'Okay', color: 'green' }, last_action: { status: 'Online', relative: 'Now', timestamp: 1 },
    is_revivable: true, is_on_wall: false, is_in_oc: false, has_early_discharge: false },
  { id: 200, name: 'Adolin', level: 60, position: 'Commander', days_in_faction: 30,
    status: { state: 'Okay', description: 'Okay', color: 'green' }, last_action: { status: 'Offline', relative: '1 hour ago', timestamp: 2 },
    is_revivable: true, is_on_wall: false, is_in_oc: false, has_early_discharge: false },
];
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(yes => { resolve = yes; });
  return { promise, resolve };
}
async function openFixture(viewport: { width: number; height: number }) {
  const { chromium } = await import(playwrightModule);
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport });
  await context.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage blocked'); } }); });
  // No outside requests or real credentials/database traffic are needed.
  await context.route('**/*', async (route: any) => {
    if (new URL(route.request().url()).origin !== new URL(base!).origin) return route.abort();
    return route.continue();
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error: Error) => errors.push(error.message));
  return { browser, context, page, errors };
}

for (const viewport of [{ width: 1280, height: 1000 }, { width: 390, height: 844 }]) {
  test(`roster partial failure, failed-only retry and stable keyboard filters at ${viewport.width}px`, { skip: !base, timeout: 45000 }, async () => {
    const { browser, context, page, errors } = await openFixture(viewport);
    try {
      let phase = 'initial';
      const gate = deferred();
      const calls: number[] = [];
      await context.route('**/api/**', async (route: any) => {
        const match = route.request().url().match(/faction\/(\d+)\/members/);
        if (!match) return route.fulfill({ json: { id: 999, name: 'Fixture leader', can_edit_guides: true } });
        assert.equal(route.request().headers()['x-torn-apikey'], undefined);
        const id = Number(match[1]);
        calls.push(id);
        if (id === 55523 && phase === 'refresh') {
          await gate.promise;
          return route.fulfill({ status: 500, json: { error: 'fixture failure' } });
        }
        if (id === 53765 && phase === 'initial') return route.fulfill({ status: 503, json: { error: 'fixture failure' } });
        return route.fulfill({ json: { members: id === 55523 ? members : [] } });
      });
      await page.goto(`${base}/roster`);
      await page.getByText(/Counts are incomplete/).waitFor();
      await page.getByRole('button', { name: 'Retry Rosharan Vanguard roster' }).waitFor();
      assert.equal(await page.getByText('Kaladin', { exact: true }).count(), 1);
      phase = 'retry';
      await page.getByRole('button', { name: 'Retry Rosharan Vanguard roster' }).click();
      await page.getByText(/Counts reflect the last successful roster/).waitFor();
      assert.equal(calls.filter(id => id === 55523).length, 1);
      assert.equal(calls.filter(id => id === 53765).length, 2);
      assert.equal(calls.filter(id => id === 56416).length, 1);
      const faction = page.getByRole('combobox', { name: 'Filter by faction' });
      await faction.selectOption('55523');
      await page.getByRole('textbox', { name: 'Search members' }).fill('kal');
      const sort = page.getByRole('button', { name: /Name/ });
      await sort.focus();
      await page.keyboard.press('Enter');
      assert.equal(await sort.getAttribute('aria-pressed'), 'true');
      assert.equal(await page.getByText('Adolin', { exact: true }).count(), 0);
      phase = 'refresh';
      await page.getByRole('button', { name: /Refresh$/ }).click();
      await page.getByText(/Refreshing: counts show/).waitFor();
      assert.equal(await page.getByText('Kaladin', { exact: true }).count(), 1);
      gate.resolve();
      await page.getByText(/Counts include stale rosters/).waitFor();
      assert.equal(await page.getByText('Kaladin', { exact: true }).count(), 1);
      assert.equal(await faction.inputValue(), '55523');
      assert.equal(await page.getByRole('textbox', { name: 'Search members' }).inputValue(), 'kal');
      assert.equal(await sort.getAttribute('aria-pressed'), 'true');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
      if (process.env.BROWSER_SCREENSHOTS) await page.screenshot({ path: `${process.env.BROWSER_SCREENSHOTS}/roster-${viewport.width}.png`, fullPage: true });
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });

  test(`admin partial roster and locked, confirmed keyboard permission updates at ${viewport.width}px`, { skip: !base, timeout: 45000 }, async () => {
    const { browser, context, page, errors } = await openFixture(viewport);
    try {
      let permission = false;
      let postCount = 0;
      let reads = 0;
      let rosterRefreshing = false;
      const rosterGate = deferred();
      const gate = deferred();
      await context.route('**/api/**', async (route: any) => {
        const request = route.request();
        if (request.url().endsWith('/api/admin/users')) {
          assert.equal(request.headers()['x-torn-apikey'], undefined);
          if (request.method() === 'POST') {
            postCount++;
            assert.equal(request.postDataJSON().userId, 100);
            await gate.promise;
            permission = true;
            // Simulate a failure delivered after the server committed.
            return route.fulfill({ status: 500, json: { error: 'delayed failure' } });
          }
          reads++;
          return route.fulfill({ json: [{ id: 100, can_edit_guides: permission }] });
        }
        const match = request.url().match(/faction\/(\d+)\/members/);
        if (match) {
          if (Number(match[1]) === 55523 && rosterRefreshing) {
            await rosterGate.promise;
            return route.fulfill({ status: 503, json: { error: 'fixture refresh failure' } });
          }
          if (Number(match[1]) === 53765) return route.fulfill({ json: { error: { code: 5, error: 'fixture rate limit' } } });
          return route.fulfill({ json: { members: Number(match[1]) === 55523 ? members : [] } });
        }
        return route.fulfill({ json: { id: 999, name: 'Fixture leader', can_edit_guides: true } });
      });
      await page.goto(`${base}/admin`);
      await page.getByText(/Torn error 5/).waitFor();
      const check = page.getByRole('checkbox', { name: 'Allow Kaladin to edit guides' });
      await check.waitFor({ state: 'visible' });
      await page.waitForFunction(() => [...document.querySelectorAll<HTMLInputElement>('input[type=checkbox]')].some(input => !input.disabled));
      assert.equal(await check.isChecked(), false);
      await page.evaluate(() => {
        (window as any).__permissionNotifications = 0;
        window.addEventListener('rosharan_session_changed', event => {
          if ((event as CustomEvent).detail?.reason === 'permissions') (window as any).__permissionNotifications++;
        });
      });
      await check.focus();
      await page.keyboard.press('Space');
      await page.waitForFunction(() => [...document.querySelectorAll<HTMLInputElement>('input[aria-label="Allow Kaladin to edit guides"]')].every(input => input.disabled));
      await page.keyboard.press('Space');
      assert.equal(await check.isChecked(), true);
      assert.equal(await page.getByRole('button', { name: 'Refresh rosters' }).isDisabled(), true);
      gate.resolve();
      await page.getByText(/Server permission confirmed: enabled/).filter({ visible: true }).waitFor();
      assert.equal(await check.isChecked(), true);
      assert.equal(await check.isDisabled(), false);
      await page.waitForFunction(() => (window as any).__permissionNotifications > 0, undefined, { timeout: 5000 });
      assert.equal(postCount, 1);
      assert.equal(reads, 2);
      rosterRefreshing = true;
      await page.getByRole('button', { name: 'Refresh rosters' }).click();
      await page.waitForFunction(() => [...document.querySelectorAll<HTMLInputElement>('input[aria-label="Allow Kaladin to edit guides"]')].every(input => input.disabled));
      assert.equal(await check.isVisible(), true);
      assert.equal(await check.isChecked(), true);
      rosterGate.resolve();
      await page.getByRole('button', { name: 'Retry Rosharan Alliance roster' }).waitFor();
      assert.equal(await check.isVisible(), true);
      assert.equal(await check.isChecked(), true);
      assert.equal(await check.isDisabled(), false);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
      if (process.env.BROWSER_SCREENSHOTS) await page.screenshot({ path: `${process.env.BROWSER_SCREENSHOTS}/admin-${viewport.width}.png`, fullPage: true });
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
