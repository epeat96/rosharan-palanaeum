import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const enabled = Boolean(process.env.ARCHIVE_BASE_URL);
const base = new URL(process.env.ARCHIVE_BASE_URL || 'http://127.0.0.1:4626/');
const prefix = base.pathname.replace(/\/$/, '');
const key = `rosharan-effects:v1:${prefix || '/'}`;
async function fixture(width, choice = 'off') {
  assert.equal(base.hostname, '127.0.0.1');
  assert.notEqual(base.port, '4321', 'Never use the user server');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  if (choice) await context.addInitScript(({ key, choice }) => localStorage.setItem(key, choice), { key, choice });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.abort();
    if (url.pathname.includes('/api/')) return route.fulfill({ json: url.pathname.endsWith('/users/me')
      ? { id: 999, name: 'Archive fixture', factionId: 55523, position: 'Leader', hasCredential: true, can_manage_permissions: true, can_manage_reports: true, can_manage_payouts: true, can_edit_guides: true }
      : url.pathname.endsWith('/admin/users') ? [] : { members: [] } });
    return route.continue();
  });
  return { browser, context, page: await context.newPage() };
}

test('roster labels remain visible and activate their fields; operational tables use readable headings', { skip: !enabled, timeout: 60000 }, async () => {
  for (const width of [320, 1440]) {
    const { browser, page } = await fixture(width);
    try {
      await page.goto(base.href);
      await page.locator('#roster-search').waitFor();
      for (const [id, name] of [['roster-search', 'Search members'], ['roster-faction-filter', 'Filter by faction']]) {
        const label = page.locator(`label[for="${id}"]`);
        assert.equal(await label.count(), 1, `${name} has a persistent visible label`);
        assert.equal(await label.isVisible(), true);
        await label.click();
        assert.equal(await page.locator(`#${id}`).evaluate(el => el === document.activeElement), true);
        assert.equal(await page.locator(`#${id}`).getAttribute('aria-label'), name);
      }
      if (width === 1440) for (const button of await page.locator('table th button').all()) {
        const style = await button.evaluate(el => ({ transform: getComputedStyle(el).textTransform, family: getComputedStyle(el).fontFamily, spacing: getComputedStyle(el).letterSpacing }));
        assert.equal(style.transform, 'none');
        assert.doesNotMatch(style.family, /Cinzel/);
        assert.equal(style.spacing, 'normal');
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    } finally { await browser.close(); }
  }
});

test('shell navigation and field-manual panels retain usable typography, insets and gutters', { skip: !enabled, timeout: 60000 }, async () => {
  for (const width of [320, 1440]) {
    const { browser, page } = await fixture(width);
    try {
      await page.goto(`${base.href.replace(/\/$/, '')}/shared`);
      await page.locator('#guide-query').waitFor();
      for (const selector of ['section[aria-label="Guide library"] form .card-body', 'article .card-body']) {
        const padding = await page.locator(selector).first().evaluate(el => parseFloat(getComputedStyle(el).paddingLeft));
        assert.equal(padding, width === 320 ? 16 : 24, selector);
      }
      const nav = width === 320 ? 'nav[aria-label="Mobile navigation"]' : 'aside';
      assert.doesNotMatch(await page.locator(`${nav} a`).last().evaluate(el => getComputedStyle(el).fontFamily), /Cinzel/);
      const gutter = await page.locator('main').evaluate(el => parseFloat(getComputedStyle(el).paddingLeft));
      assert.equal(gutter, width === 320 ? 16 : 32);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    } finally { await browser.close(); }
  }
});

test('both actual documents expose one effects control and preserve the choice across login navigation and reload', { skip: !enabled || process.env.ARCHIVE_SHARED_ONLY === '1', timeout: 60000 }, async () => {
  const { browser, page } = await fixture(320, null);
  try {
    await page.goto(`${base.href.replace(/\/$/, '')}/login`);
    const off = page.getByRole('button', { name: 'Keep effects off', exact: true });
    await off.waitFor();
    assert.equal(await off.evaluate(el => el === document.activeElement), true);
    assert.equal(await page.getByRole('dialog').count(), 1);
    await off.click();
    const toggle = page.getByRole('switch');
    assert.equal(await toggle.count(), 1);
    assert.equal(await toggle.evaluate(el => el === document.activeElement), true);
    await toggle.click();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), 'on');
    await page.getByLabel('Torn API key', { exact: true }).fill('0123456789abcdef');
    await page.getByRole('button', { name: 'Verify & Enter', exact: true }).click();
    await page.waitForURL(base.href);
    assert.equal(await page.getByRole('switch').count(), 1);
    await page.waitForFunction(() => document.documentElement.dataset.effects === 'on');
    assert.equal(await page.getByRole('dialog').count(), 0);
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.effects === 'on');
    await page.getByRole('switch').click();
    await page.waitForFunction(() => document.documentElement.dataset.effects === 'off');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), 'off');
  } finally { await browser.close(); }
});

test('actual shells keep effects behind usable content, resolve local cursor assets and reflow on/off', { skip: !enabled || process.env.ARCHIVE_SHARED_ONLY === '1', timeout: 120000 }, async () => {
  for (const width of [320, 1440]) for (const choice of ['off', 'on']) {
    const { browser, context, page } = await fixture(width, choice);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      for (const path of ['login', 'war', 'shared', 'roster', 'dashboard']) {
        await page.goto(`${base.href.replace(/\/$/, '')}/${path}`);
        await page.waitForFunction(choice => document.documentElement.dataset.effects === choice, choice);
        const toggle = page.getByRole('switch');
        assert.equal(await toggle.count(), 1, `${path}: exactly one effects control`);
        const result = await toggle.evaluate(el => {
          const rect = el.getBoundingClientRect(), style = getComputedStyle(el);
          const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          return { hit: el.contains(hit), height: rect.height, overflow: document.documentElement.scrollWidth > innerWidth,
            cursor: getComputedStyle(document.body).cursor, text: style.color, surface: style.backgroundColor };
        });
        assert.ok(result.hit, `${path} ${width} ${choice}: effects control receives pointer hits`);
        assert.ok(result.height >= 44);
        assert.equal(result.overflow, false, `${path} ${width} ${choice}: document overflow`);
        if (choice === 'on') {
          await page.waitForFunction(() => document.documentElement.dataset.effectsCursor === 'on');
          const cursor = await page.locator('body').evaluate(el => getComputedStyle(el).cursor);
          assert.match(cursor, /url\(/);
          const asset = new URL(cursor.match(/url\(["']?([^"')]+)/)[1], base);
          assert.equal(asset.origin, base.origin);
          assert.ok(asset.pathname.startsWith(`${prefix}/`));
          assert.equal((await context.request.get(asset.href)).status(), 200);
          if (path === 'login') assert.equal(await page.locator('#auth-api-key-input').evaluate(el => getComputedStyle(el).cursor), 'text');
        }
        if (process.env.ARCHIVE_EVIDENCE_DIR && ['login', 'war', 'shared'].includes(path)) {
          mkdirSync(process.env.ARCHIVE_EVIDENCE_DIR, { recursive: true });
          await page.screenshot({ path: resolve(process.env.ARCHIVE_EVIDENCE_DIR, `${prefix ? 'subpath' : 'root'}-${path}-${width}-${choice}.png`), fullPage: true });
        }
        // The switch must remain reachable after 200% text enlargement as well.
        await page.evaluate(() => document.documentElement.style.fontSize = '200%');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${path}: 200% reflow`);
      }
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  }
});

test('actual login with blocked storage dismisses consent once and keeps sign-in interactive', { skip: !enabled || process.env.ARCHIVE_SHARED_ONLY === '1', timeout: 60000 }, async () => {
  const { browser, context, page } = await fixture(320, null);
  await context.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked fixture storage', 'SecurityError'); } }));
  try {
    await page.goto(`${base.href.replace(/\/$/, '')}/login`);
    await page.getByRole('button', { name: 'Keep effects off', exact: true }).click();
    await page.getByLabel('Torn API key', { exact: true }).fill('0123456789abcdef');
    await page.getByRole('switch').click();
    await page.getByRole('switch').click();
    assert.equal(await page.getByRole('dialog').count(), 0);
    assert.equal(await page.getByLabel('Torn API key', { exact: true }).inputValue(), '0123456789abcdef');
    await page.getByRole('button', { name: 'Show key', exact: true }).click();
    assert.equal(await page.getByLabel('Torn API key', { exact: true }).getAttribute('type'), 'text');
  } finally { await browser.close(); }
});
