import { openWarDisclosure } from '../helpers/war-disclosures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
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
      : url.pathname.endsWith('/admin/users') || url.pathname.endsWith('/war/reports') ? []
      : url.pathname.endsWith('/war/import-jobs') ? { ok: true, jobs: [] }
      : url.pathname.endsWith('/dashboard') ? { faction: { id: 55523, name: 'Rosharan Alliance' }, roster: { state: 'fresh', source: 'Fixture', counts: { members: 10, online: 3, hospitalized: 1 }, updatedAt: Date.now(), retryAt: null }, library: { state: 'ready', reports: [], guides: [] } }
      : { members: [] } });
    return route.continue();
  });
  return { browser, context, page: await context.newPage() };
}

test('saved effects state and control geometry survive navigation before hydration', { skip: !enabled || process.env.ARCHIVE_SHARED_ONLY === '1', timeout: 60000 }, async () => {
  for (const choice of ['on', 'off']) {
    const { browser, context, page } = await fixture(390, choice);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      for (const path of ['login', 'war', 'shared']) {
        let release;
        const held = new Promise(resolve => { release = resolve; });
        const holdHydration = async route => { await held; await route.continue(); };
        await context.route('**/src/components/effects/EffectsExperience.tsx*', holdHydration);
        try {
          await page.goto(`${base.href.replace(/\/$/, '')}/${path}`, { waitUntil: 'domcontentloaded' });
          const toggle = page.getByRole('switch');
          await toggle.waitFor();
          assert.equal(await page.locator('.effects-experience').getAttribute('data-effects-ready'), 'false');
          const measure = () => toggle.evaluate(el => {
            const rect = el.getBoundingClientRect(), style = getComputedStyle(el);
            return { text: el.innerText.replace(/\s+/g, ' ').trim(), width: rect.width, height: rect.height,
              background: style.backgroundColor, border: style.borderColor, shadow: style.boxShadow };
          });
          const before = await measure();
          assert.equal(before.text, choice === 'on' ? 'Effects: On' : 'Effects: Off', `${path}: saved state is visible before React loads`);
          assert.equal(await page.locator('.effects-atmosphere, .effects-seam, dialog[open]').count(), 0);
          assert.notEqual(await page.locator('html').getAttribute('data-effects-cursor'), 'on');
          release();
          await page.locator('.effects-experience[data-effects-ready="true"]').waitFor();
          await page.waitForFunction(choice => document.documentElement.dataset.effects === choice, choice);
          assert.deepEqual(await measure(), before, `${path}: hydration must not change the visible switch`);
          assert.equal(await toggle.getAttribute('aria-checked'), String(choice === 'on'));
          assert.equal(await page.evaluate(key => localStorage.getItem(key), key), choice);
        } finally {
          release();
          await context.unroute('**/src/components/effects/EffectsExperience.tsx*', holdHydration);
        }
      }
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  }
});

async function operateEnlargedSwitch(page, choice, reduced = false) {
  const toggle = page.getByRole('switch');
  await page.evaluate(() => document.documentElement.style.fontSize = '200%');
  const reflow = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    loading: document.querySelector('[data-page-loading]')?.getAttribute('data-state'),
    overflow: [...document.querySelectorAll('body *')].filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
      .map(el => ({ tag: el.tagName, class: el.className?.toString(), left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right }))
      .filter(el => el.left < -.5 || el.right > innerWidth + .5).slice(0, 10) }));
  assert.equal(reflow.scrollWidth <= reflow.width, true, `200% text reflows: ${JSON.stringify(reflow)}`);
  await page.keyboard.press('Tab');
  await toggle.focus();
  await toggle.scrollIntoViewIfNeeded();
  const result = await toggle.evaluate(el => {
    const rect = el.getBoundingClientRect();
    return { focus: el === document.activeElement, outline: el.matches(':focus-visible') && getComputedStyle(el).outlineStyle === 'solid',
      visible: rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth,
      hit: el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)), height: rect.height };
  });
  assert.ok(result.focus && result.outline && result.visible && result.hit && result.height >= 44, JSON.stringify(result));
  const changed = choice === 'on' ? 'off' : 'on';
  async function assertChoice(expected) {
    await page.waitForFunction(expected => document.documentElement.dataset.effects === expected, expected);
    await page.waitForFunction(expected => document.documentElement.dataset.effectsMotion === expected, expected === 'on' && !reduced ? 'on' : 'off');
    await page.waitForFunction(expected => document.documentElement.dataset.effectsCursor === expected, expected);
    assert.equal(await toggle.getAttribute('aria-checked'), String(expected === 'on'));
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), expected);
    assert.equal(await page.locator('.effects-atmosphere').count(), expected === 'on' && !reduced ? 1 : 0);
  }
  await page.keyboard.press('Enter');
  await assertChoice(changed);
  await toggle.click();
  await assertChoice(choice);
  return result;
}

test('actual war commands use eligible targeting cursors and retain native disabled hit targets and action barriers', { skip: !enabled, timeout: 60000 }, async () => {
  const { browser, page } = await fixture(1440);
  const evidence = [];
  try {
    await page.goto(`${base.href.replace(/\/$/, '')}/war`);
    const commands = ['Fetch Data', 'Load Report'].map(name => page.getByRole('button', { name, exact: true }));
    for (const command of commands) await command.waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some(el => el.textContent === 'Fetch Data' && !el.disabled));
    const start = page.getByLabel('Start Date (UTC)', { exact: true });
    const date = await start.inputValue();
    await page.evaluate(() => {
      window.disabledCommandClicks = 0;
      document.addEventListener('click', event => {
        if (event.target.closest('button:disabled')) window.disabledCommandClicks++;
      }, true);
    });
    const mutations = [];
    page.on('request', request => { if (request.url().includes('/api/war/') && request.method() !== 'GET') mutations.push(request.url()); });
    for (const state of ['off', 'on', 'reduced', 'forced-colors']) {
      if (state === 'on') await page.getByRole('switch').click();
      if (state === 'reduced') await page.emulateMedia({ reducedMotion: 'reduce' });
      if (state === 'forced-colors') await page.emulateMedia({ forcedColors: 'active' });
      const eligible = state === 'on' || state === 'reduced';
      await page.waitForFunction(expected => document.documentElement.dataset.effectsCursor === expected, eligible ? 'on' : 'off');
      await page.waitForFunction(expected => document.documentElement.dataset.effectsMotion === expected, state === 'on' ? 'on' : 'off');
      for (const disabled of [false, true]) {
        if (disabled) await start.fill('');
        for (const command of commands) {
          await command.scrollIntoViewIfNeeded();
          const result = await command.evaluate(el => {
            const rect = el.getBoundingClientRect(), style = getComputedStyle(el);
            const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
            return { name: el.textContent, disabled: el.disabled, nativeDisabled: el.matches(':disabled'), cursor: style.cursor, pointerEvents: style.pointerEvents,
              hit: el.contains(hit), hitCursor: hit && getComputedStyle(hit).cursor, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
          });
          evidence.push({ state, ...result });
          console.log('Actual command cursor:', JSON.stringify({ state, ...result }));
          assert.equal(result.disabled, disabled);
          assert.equal(result.nativeDisabled, disabled);
          if (eligible) {
            assert.equal(result.hit, true, JSON.stringify(result));
            assert.equal(result.pointerEvents, 'auto');
            if (disabled) {
              assert.equal(result.cursor, 'not-allowed');
              assert.equal(result.hitCursor, 'not-allowed');
            } else {
              assert.match(result.cursor, /targeting-cursor.*16 16.*pointer/);
              assert.match(result.hitCursor, /targeting-cursor.*16 16.*pointer/);
            }
          } else {
            assert.doesNotMatch(result.cursor, /targeting-cursor/);
            assert.doesNotMatch(result.hitCursor, /targeting-cursor/);
            if (!disabled) assert.equal(result.cursor, 'pointer');
          }
          if (disabled) {
            await page.mouse.click(result.x, result.y);
            await command.evaluate(el => {
              if (!(el instanceof HTMLButtonElement)) throw new Error('Expected a native command button');
              el.click(); el.focus();
            });
            assert.equal(await command.evaluate(el => el === document.activeElement), false, 'Disabled native command cannot receive focus');
          }
        }
        if (disabled) await start.fill(date);
      }
    }
    assert.equal(await page.evaluate(() => window.disabledCommandClicks), 0, 'Disabled native commands dispatch no click');
    assert.deepEqual(mutations, [], 'Disabled clicks cannot mutate import/report state');
  } finally {
    try {
      if (process.env.ARCHIVE_EVIDENCE_DIR) {
        mkdirSync(process.env.ARCHIVE_EVIDENCE_DIR, { recursive: true });
        writeFileSync(resolve(process.env.ARCHIVE_EVIDENCE_DIR, `${prefix ? 'subpath' : 'root'}-command-cursors.json`), JSON.stringify(evidence, null, 2));
      }
    } finally { await browser.close(); }
  }
});

test('roster labels remain visible and activate their fields; operational tables use readable headings', { skip: !enabled, timeout: 60000 }, async () => {
  for (const width of [320, 1440]) {
    const { browser, page } = await fixture(width);
    try {
      await page.goto(base.href);
      await page.locator('astro-island[component-url*="harness"]:not([ssr])').waitFor({ state: 'attached' });
      await page.getByText('Archive fixture', { exact: true }).waitFor();
      await page.locator('#roster-search').waitFor();
      for (const [id, name] of [['roster-search', 'Search members'], ['roster-faction-filter', 'Filter by faction']]) {
        const label = page.locator(`label[for="${id}"]`);
        await label.waitFor();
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
      for (const selector of ['section[aria-label="Guide library"] form > .theme-panel-body', 'article > .theme-panel-body']) {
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
    assert.equal(await page.getByRole('switch').count(), 1, 'Actual login exposes its global Effects control');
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
        if (path === 'login') assert.equal(await page.locator('form').evaluate(el => parseFloat(getComputedStyle(el).paddingLeft)), width === 320 ? 16 : 24, 'Sign-in content inset');
        if (choice === 'on') {
          await page.locator('.effects-atmosphere').waitFor({ state: 'attached' });
          const layers = await page.evaluate(() => {
            const canvas = document.querySelector('.effects-atmosphere');
            canvas.style.pointerEvents = 'auto';
            try { return [...document.querySelectorAll('.effects-switch, main h1, .app-profile button')].filter(el => el.checkVisibility()).map(el => {
              const rect = el.getBoundingClientRect(), hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
              return { element: el.tagName + ':' + el.textContent.trim().slice(0, 40), paintedAbove: el.contains(hit),
                ancestors: [...(function* () { for (let node = el; node; node = node.parentElement) yield node; })()].map(node => ({ tag: node.tagName, z: getComputedStyle(node).zIndex, position: getComputedStyle(node).position, isolation: getComputedStyle(node).isolation })) };
            }); } finally { canvas.style.pointerEvents = ''; }
          });
          assert.ok(layers.every(layer => layer.paintedAbove), JSON.stringify(layers));
          if (process.env.ARCHIVE_EVIDENCE_DIR) writeFileSync(resolve(process.env.ARCHIVE_EVIDENCE_DIR, `${prefix ? 'subpath' : 'root'}-${path}-${width}-layers.json`), JSON.stringify(layers, null, 2));
          await page.waitForFunction(() => document.documentElement.dataset.effectsCursor === 'on');
          const cursor = await page.locator('body').evaluate(el => getComputedStyle(el).cursor);
          assert.match(cursor, /url\(/);
          const asset = new URL(cursor.match(/url\(["']?([^"')]+)/)[1], base);
          assert.equal(asset.origin, base.origin);
          assert.ok(asset.pathname.startsWith(`${prefix}/`) || asset.pathname.startsWith('/@fs/'), 'Dev Vite filesystem URLs stay local; production prefix is checked by the CSP build probe');
          assert.equal((await context.request.get(asset.href)).status(), 200);
          if (path === 'login') assert.equal(await page.locator('#auth-api-key-input').evaluate(el => getComputedStyle(el).cursor), 'text');
        }
        if (process.env.ARCHIVE_EVIDENCE_DIR && ['login', 'war', 'shared'].includes(path)) {
          mkdirSync(process.env.ARCHIVE_EVIDENCE_DIR, { recursive: true });
          await page.screenshot({ path: resolve(process.env.ARCHIVE_EVIDENCE_DIR, `${prefix ? 'subpath' : 'root'}-${path}-${width}-${choice}.png`), fullPage: true });
        }
        await operateEnlargedSwitch(page, choice);
      }
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  }
});

test('persistent actual-shell switch operates by keyboard and pointer after 200% text at narrow and short reduced-motion viewports', { skip: !enabled || process.env.ARCHIVE_SHARED_ONLY === '1', timeout: 60000 }, async () => {
  const evidence = [];
  for (const path of ['login', 'war']) for (const height of [740, 256]) {
    const { browser, page } = await fixture(320);
    try {
      await page.setViewportSize({ width: 320, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`${base.href.replace(/\/$/, '')}/${path}`);
      await page.waitForFunction(() => document.documentElement.dataset.effects === 'off');
      evidence.push({ path, viewportHeight: height, ...await operateEnlargedSwitch(page, 'off', true) });
    } finally { await browser.close(); }
  }
  if (process.env.ARCHIVE_EVIDENCE_DIR) writeFileSync(resolve(process.env.ARCHIVE_EVIDENCE_DIR, `${prefix ? 'subpath' : 'root'}-enlarged-switch.json`), JSON.stringify(evidence, null, 2));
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

test('fresh actual-shell consent reflows at 200% text and 320x256 with focused off action reachable', { skip: !enabled || process.env.ARCHIVE_SHARED_ONLY === '1', timeout: 60000 }, async () => {
  for (const path of ['login', 'war']) for (const height of [740, 256]) {
    const { browser, page } = await fixture(320, null);
    try {
      await page.setViewportSize({ width: 320, height });
      await page.goto(`${base.href.replace(/\/$/, '')}/${path}`);
      const dialog = page.getByRole('dialog', { name: 'Enable atmospheric effects?' });
      await dialog.waitFor();
      await page.evaluate(() => document.documentElement.style.fontSize = '200%');
      const off = page.getByRole('button', { name: 'Keep effects off', exact: true });
      await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
      const result = await off.evaluate(el => {
        const dialog = el.closest('dialog'), rect = dialog.getBoundingClientRect(), button = el.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
          scroll: dialog.scrollWidth, client: dialog.clientWidth, page: document.documentElement.scrollWidth,
          focus: el === document.activeElement, outline: getComputedStyle(el).outlineStyle,
          reachable: button.top >= rect.top && button.bottom <= rect.bottom };
      });
      assert.ok(result.left >= 0 && result.right <= 320 && result.top >= 0 && result.bottom <= height, JSON.stringify(result));
      assert.ok(result.scroll <= result.client && result.page <= 320, JSON.stringify(result));
      assert.ok(result.focus && result.reachable, JSON.stringify(result));
      await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
      assert.equal(await off.evaluate(el => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle === 'solid'), true);
      await page.keyboard.press('Enter');
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(await page.getByRole('switch').evaluate(el => el === document.activeElement), true);
    } finally { await browser.close(); }
  }
});

test('actual-parent history and loaded report retain standard insets and field spacing', { skip: !enabled, timeout: 60000 }, async () => {
  const metadata = { id: '10000000-0000-4000-8000-000000000001', name: 'Integrated armor report', revision: 2, created_at: 1772323200, updated_at: 1772324200, archived_at: null, war_result: 'victory' };
  const report = { snapshotToken: 'synthetic-snapshot', snapshotId: 'synthetic-snapshot', warResult: 'victory', report: metadata,
    provenance: { version: 1, from: 1772323200, to: 1772409599, warId: '46631', outcome: 'victory', factionId: 55523, trust: 'verified' },
    meta: { ourFactionId: 55523, opposingFactionName: 'Fixture', factionMeanValidScore: 0, totalDefensiveHosps: 0, totalDefensiveRevives: 0, totalOffensiveRevives: 0 },
    attacks: { total: 0, totalValid: 0, totalInvalid: 0, inside: 0, validOutside: 0, invalidOutside: 0, uniqueAttackers: 0, members: [] },
    revives: { total: 0, successful: 0, failed: 0, uniqueRevivers: 0, members: [] } };
  for (const width of [320, 1440]) {
    const { browser, context, page } = await fixture(width);
    await context.route('**/api/war/**', route => {
      const path = new URL(route.request().url()).pathname;
      return route.fulfill({ json: path.endsWith('/reports') ? [metadata] : path.endsWith('/import-jobs') ? { ok: true, jobs: [] } : report });
    });
    try {
      await page.goto(`${base.href.replace(/\/$/, '')}/war`);
      const history = page.getByRole('region', { name: 'Saved report history', exact: true });
      await openWarDisclosure(page, 'war-report-history');
      await page.getByRole('button', { name: 'Open Integrated armor report', exact: true }).click();
      const loaded = page.getByRole('region', { name: 'Loaded report', exact: true }).locator('#war-report-overview');
      await loaded.waitFor();
      for (const panel of [history, loaded]) {
        const metrics = await panel.evaluate(el => ({ padding: parseFloat(getComputedStyle(el).paddingLeft), fields: [...el.querySelectorAll('.theme-field')].map(field => ({ gap: getComputedStyle(field).rowGap, direction: getComputedStyle(field).flexDirection })) }));
        assert.equal(metrics.padding, width === 320 ? 16 : 24);
        assert.ok(metrics.fields.length > 0);
        for (const field of metrics.fields) assert.deepEqual(field, { gap: '8px', direction: 'column' });
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    } finally { await browser.close(); }
  }
});
