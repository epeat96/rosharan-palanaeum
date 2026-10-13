// Requires the running theme dev server, disposable JWT secret, and Playwright.
// THEME_PLAYWRIGHT_PACKAGE can point to another worktree's package.json.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { SignJWT } from 'jose';
const require = createRequire(process.env.THEME_PLAYWRIGHT_PACKAGE || new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');
const browser = await chromium.launch({ headless: true });
const fixture = readFileSync(new URL('./fixture.html', import.meta.url), 'utf8');
const token = await new SignJWT({ id: 1, name: 'Theme Fixture', factionId: 55523, position: 'Member' })
  .setProtectedHeader({ alg: 'HS256' }).setExpirationTime('1h')
  .sign(new TextEncoder().encode('theme-disposable-visual-test-secret'));
try {
  for (const width of [1280, 320]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await context.addCookies([{ name: 'rosharan_jwt', value: token, domain: '127.0.0.1', path: '/' }]);
    await context.addInitScript(() => {
      localStorage.setItem('rosharan_auth_verified', 'true');
      localStorage.setItem('rosharan_player_name', 'Theme Fixture');
    });
    const page = await context.newPage();
    for (const route of ['/tools/dashboard', '/roster', '/war/accolades']) {
      await page.goto('http://127.0.0.1:4512' + route);
      await page.locator('main').waitFor();
      if (route === '/tools/dashboard') await page.getByText('No API key stored.', { exact: false }).waitFor();
      if (route === '/roster') await page.getByText('No API key found.', { exact: false }).waitFor();
      const result = await page.evaluate(() => ({ title: document.title, width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
      console.log(JSON.stringify({ route, ...result }));
      await page.screenshot({ path: `/tmp/rosharan-theme-${route.split('/').pop()}-${width}.png`, fullPage: true });
    }
    await page.goto('http://127.0.0.1:4512/tools/dashboard');
    await page.getByText('No API key stored.', { exact: false }).waitFor();
    await page.locator('main').evaluate((main, html) => { main.innerHTML = html; }, fixture);
    const result = await page.evaluate(() => {
      function luminosity(color) {
        return color.match(/[\d.]+/g).slice(0, 3).map(c => Number(c) / 255)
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
    await page.screenshot({ path: `/tmp/rosharan-theme-fixture-${width}.png`, fullPage: true });
    console.log(JSON.stringify({ width, passed: 'contrast, readability, component tokens, reduced motion, keyboard focus', ...result }));
    await context.close();
  }
} finally {
  await browser.close();
}
