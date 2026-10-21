// Reuses the supported mobile fixture; no server/login/JWT harness here.
import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const enabled = process.env.RUN_THEME_BROWSER === '1';
test('shared theme computed contrast, readability, tokens, reduced motion and keyboard focus', {
  skip: enabled ? false : 'Set RUN_THEME_BROWSER=1 and MOBILE_BASE_URL to an owned mobile fixture (see tests/theme/README.md)', timeout: 60000,
}, async () => {
  assert.ok(process.env.MOBILE_BASE_URL, 'Start the supported tests/mobile-design/fixture server and set MOBILE_BASE_URL');
  const base = new URL(process.env.MOBILE_BASE_URL);
  assert.equal(base.protocol, 'http:'); assert.equal(base.hostname, '127.0.0.1');
  assert.ok(Number(base.port) > 1024); assert.ok(['/', '/palanaeum', '/palanaeum/'].includes(base.pathname));
  assert.equal(base.username + base.password + base.search + base.hash, '');
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  const fixture = readFileSync(new URL('./fixture.html', import.meta.url), 'utf8');
  try {
    for (const width of [1280, 320]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      await context.addInitScript(() => {
        localStorage.setItem('rosharan_auth_verified', 'true');
        localStorage.setItem('rosharan_player_name', 'Theme Fixture');
      });
      // Fixture-only client responses; all non-loopback network is blocked.
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== base.origin) return route.abort();
        if (url.pathname.includes('/api/')) return route.fulfill({ json: url.pathname.endsWith('/users/me')
          ? { id: 999, name: 'Theme Fixture', factionId: 55523, position: 'Leader', hasCredential: true, can_edit_guides: true, can_manage_payouts: true, can_manage_reports: true, can_manage_permissions: true }
          : url.pathname.endsWith('/admin/users') ? [] : { members: [] } });
        return route.continue();
      });
      const page = await context.newPage();
      await page.goto(base.href);
      assert.match(await page.title(), /Mobile fixture/, 'Use the isolated mobile fixture, not an application server');
      await page.getByText('Total Budget ($):', { exact: true }).waitFor();
      await page.locator('main').evaluate((main, html) => { main.innerHTML = html; }, fixture);
      const result = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const pixels = canvas.getContext('2d', { willReadFrequently: true });
      function luminosity(color) {
        pixels.clearRect(0, 0, 1, 1); pixels.fillStyle = color; pixels.fillRect(0, 0, 1, 1);
        const channels = pixels.getImageData(0, 0, 1, 1).data;
        if (channels[3] !== 255) throw new Error(`Theme fixture contrast requires an opaque computed color: ${color}`);
        return [...channels].slice(0, 3).map(c => c / 255)
          .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
          .reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
      }
      function ratio(a, b) {
          const [high, low] = [luminosity(a), luminosity(b)].sort((a, b) => b - a);
          return (high + .05) / (low + .05);
        }
        const ratios = Object.fromEntries(['secondary-badge', 'error-badge', 'secondary-alert', 'error-alert', 'disabled-control'].map(id => {
          const c = getComputedStyle(document.getElementById(id));
          return [id, ratio(c.color, c.backgroundColor)];
        }));
        const evidence = getComputedStyle(document.getElementById('evidence'));
        const surface = getComputedStyle(document.querySelector('#theme-fixture .card'));
        return {
          ratios, metadataRatio: ratio(evidence.color, surface.backgroundColor), metadataSize: evidence.fontSize,
          tableSize: getComputedStyle(document.querySelector('#disabled-row td')).fontSize,
          rowOpacity: getComputedStyle(document.getElementById('disabled-row')).opacity,
          numeric: getComputedStyle(document.getElementById('fixture-input')).fontVariantNumeric,
          border: getComputedStyle(document.getElementById('disabled-control')).borderTopWidth,
          radius: getComputedStyle(document.getElementById('disabled-control')).borderTopLeftRadius,
          motion: getComputedStyle(document.getElementById('focus-control')).transitionDuration,
          overflow: getComputedStyle(document.body).overflowX,
        };
      });
      for (const [id, value] of Object.entries(result.ratios)) assert.ok(value >= 4.5, `${id}: ${value}`);
      assert.ok(result.metadataRatio >= 4.5);
      assert.ok(parseFloat(result.metadataSize) >= 12);
      assert.ok(parseFloat(result.tableSize) >= 12);
      assert.equal(result.rowOpacity, '1');
      assert.match(result.numeric, /tabular-nums/);
      assert.ok(parseFloat(result.border) <= 1.5);
      assert.ok(parseFloat(result.radius) > 0);
      assert.ok(result.motion.split(',').every(duration => parseFloat(duration) <= .00001));
      assert.equal(result.overflow, 'visible');
      // Actual keyboard modality must preserve a visible outline despite focus:outline-none.
      await page.locator('#focus-control').focus();
      await page.keyboard.press('Tab');
      await page.locator('#fixture-input').evaluate(input => { input.focus(); });
      const focus = await page.locator('#fixture-input').evaluate(input => ({
        visible: input.matches(':focus-visible'), style: getComputedStyle(input).outlineStyle, width: getComputedStyle(input).outlineWidth,
      }));
      assert.equal(focus.visible, true);
      assert.equal(focus.style, 'solid');
      assert.ok(parseFloat(focus.width) >= 2);
      console.log(JSON.stringify({ width, passed: 'contrast, readability, component tokens, reduced motion, keyboard focus', ...result }));
      await context.close();
    }
  } finally { await browser.close(); }
});
