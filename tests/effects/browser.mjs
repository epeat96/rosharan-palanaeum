// Synthetic-only: never aim this suite at an authenticated application server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const enabled = Boolean(process.env.EFFECTS_BASE_URL);

test('effects consent, persistence, media eligibility, cursor and failure recovery', { skip: enabled ? false : 'Set EFFECTS_BASE_URL to the owned effects fixture', timeout: 120000 }, async () => {
  const base = new URL(process.env.EFFECTS_BASE_URL);
  assert.equal(base.hostname, '127.0.0.1');
  assert.equal(base.protocol, 'http:');
  assert.ok(Number(base.port) > 1024 && Number(base.port) !== 4321);
  const key = `rosharan-effects:v1:${base.pathname.replace(/\/+$/, '') || '/'}`;
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  async function context(options = {}, choice) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options });
    await ctx.route('**/*', route => new URL(route.request().url()).origin === base.origin ? route.continue() : route.abort());
    if (choice !== undefined) await ctx.addInitScript(({ key, choice }) => { if (localStorage.getItem(key) === null) localStorage.setItem(key, choice); }, { key, choice });
    return ctx;
  }
  async function page(ctx) {
    const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', error => errors.push(error.message));
    await p.goto(base.href);
    assert.equal(await p.title(), 'Isolated effects fixture');
    await p.locator('[data-effects-ready="true"]').waitFor({ state: 'attached' });
    return p;
  }
  async function attr(p, name, value) { await p.waitForFunction(([n, v]) => document.documentElement.getAttribute(n) === v, [name, value]); }
  const cursor = (p, selector) => p.locator(selector).evaluate(el => getComputedStyle(el).cursor);
  try {
    const fresh = await context(); const p = await page(fresh);
    assert.equal(await p.locator('dialog[open]').count(), 1);
    assert.equal(await p.evaluate(() => document.activeElement?.textContent), 'Keep effects off');
    await attr(p, 'data-effects', 'off');
    assert.equal(await cursor(p, '.effects-dialog'), 'auto');
    await p.keyboard.press('Tab');
    assert.ok(await p.locator('.effects-dialog').evaluate(el => el.contains(document.activeElement)), 'native modal contains keyboard focus');
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(key => localStorage.getItem(key), key), 'off');
    assert.equal(await p.locator('dialog[open]').count(), 0);
    assert.equal(await p.evaluate(() => document.activeElement?.getAttribute('role')), 'switch');
    await p.reload(); await p.locator('[data-effects-ready="true"]').waitFor({ state: 'attached' });
    assert.equal(await p.locator('dialog[open]').count(), 0);
    await p.getByRole('switch').click();
    await attr(p, 'data-effects', 'on'); await attr(p, 'data-effects-motion', 'on'); await attr(p, 'data-effects-cursor', 'on');
    assert.equal(await p.locator('.effects-seam').count(), 1);
    assert.equal(await p.evaluate(key => localStorage.getItem(key), key), 'on');
    assert.match(await cursor(p, '#action'), /targeting-cursor.*16 16.*pointer/);
    assert.equal(await cursor(p, '#notes'), 'text');
    assert.equal(await cursor(p, '#resize'), 'ew-resize');
    assert.equal(await cursor(p, '#utility-resize'), 'col-resize');
    assert.equal(await cursor(p, '#class-resize'), 'ns-resize');
    assert.equal(await cursor(p, '#drag'), 'grab');
    assert.equal(await cursor(p, '#editable'), 'text');
    assert.equal(await cursor(p, '#explicit-grab'), 'grab');
    assert.equal(await cursor(p, '#disabled'), 'not-allowed');
    assert.equal(await cursor(p, '#fieldset-disabled'), 'not-allowed');
    for (const selector of ['#disabled', '#fieldset-disabled']) {
      assert.equal(await p.locator(selector).evaluate(el => {
        const rect = el.getBoundingClientRect();
        return el.matches(':disabled') && getComputedStyle(el).pointerEvents === 'auto'
          && el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      }), true, `${selector}: native-disabled button remains the pointer hit target`);
    }
    assert.equal(await p.locator('#aria-disabled').evaluate(el => getComputedStyle(el).pointerEvents), 'none', 'Do not remove aria-disabled activation barriers');
    await p.getByRole('button', { name: 'Open record dialog' }).click();
    assert.equal(await cursor(p, '#record-dialog button'), 'auto');
    await p.getByRole('button', { name: 'Close record dialog' }).click();
    await p.getByRole('button', { name: 'Record action', exact: true }).click();
    assert.equal(await p.locator('#count').textContent(), '1', 'decoration cannot intercept clicks');
    assert.equal(await p.locator('.effects-atmosphere').evaluate(el => getComputedStyle(el).pointerEvents), 'none');
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await attr(p, 'data-effects-motion', 'off'); await attr(p, 'data-effects-cursor', 'on');
    assert.equal(await p.locator('canvas, .effects-seam').count(), 0);
    assert.equal(await p.getByRole('switch').getAttribute('aria-checked'), 'true');
    await p.emulateMedia({ reducedMotion: 'no-preference', forcedColors: 'active' });
    await attr(p, 'data-effects-cursor', 'off');
    assert.doesNotMatch(await cursor(p, '#action'), /targeting-cursor/);
    await p.emulateMedia({ forcedColors: 'none' });
    await attr(p, 'data-effects-cursor', 'on');
    // Simulate visibility transitions deterministically; lifecycle unit tests prove scheduling cleanup.
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await attr(p, 'data-effects-motion', 'off'); assert.equal(await p.locator('canvas').count(), 0);
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange')); });
    await attr(p, 'data-effects-motion', 'on');
    const cdp = await fresh.newCDPSession(p);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await attr(p, 'data-effects-cursor', 'off');
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await attr(p, 'data-effects-cursor', 'on');
    const other = await page(fresh);
    await other.getByRole('switch').click(); await attr(p, 'data-effects', 'off');
    assert.equal(await p.locator('canvas').count(), 0);
    assert.doesNotMatch(await cursor(p, '#action'), /targeting-cursor/);
    await p.locator('#notes').focus();
    await other.evaluate(key => localStorage.setItem(key, 'invalid'), key);
    await p.locator('dialog[open]').waitFor();
    await other.evaluate(key => localStorage.setItem(key, 'on'), key);
    await attr(p, 'data-effects', 'on'); assert.equal(await p.locator('dialog[open]').count(), 0, 'external choice dismisses obsolete prompt');
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'notes', 'restore the actual prior focus target');
    await other.evaluate(key => localStorage.setItem(`${key}-other`, 'off'), key);
    await attr(p, 'data-effects', 'on');
    await other.evaluate(() => localStorage.clear()); await p.locator('dialog[open]').waitFor();
    await p.getByRole('button', { name: 'Close effects prompt' }).click();
    await attr(other, 'data-effects', 'off');
    await fresh.close();

    for (const choice of ['on', 'off', 'invalid']) {
      const ctx = await context({}, choice); const q = await page(ctx);
      assert.equal(await q.locator('dialog[open]').count(), choice === 'invalid' ? 1 : 0);
      if (choice === 'invalid') await q.getByRole('button', { name: 'Turn on effects', exact: true }).click();
      await attr(q, 'data-effects', choice === 'off' ? 'off' : 'on');
      await q.reload(); await q.locator('[data-effects-ready="true"]').waitFor({ state: 'attached' });
      assert.equal(await q.locator('dialog[open]').count(), 0);
      await ctx.close();
    }
    const blocked = await context();
    await blocked.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('blocked', 'QuotaExceededError'); }; });
    const b = await page(blocked); await b.getByRole('button', { name: 'Keep effects off' }).click();
    assert.match(await b.locator('.effects-feedback').textContent(), /this page.*could not.*saved/i);
    await b.getByRole('switch').click(); await attr(b, 'data-effects', 'on');
    await b.waitForTimeout(100); assert.equal(await b.locator('dialog[open]').count(), 0);
    await blocked.close();

    const failed = await context({}, 'on');
    await failed.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
    const f = await page(failed); await attr(f, 'data-effects-cursor', 'off'); await attr(f, 'data-effects-motion', 'off');
    assert.equal(await f.getByRole('switch').getAttribute('aria-checked'), 'true');
    await f.getByRole('button', { name: 'Record action', exact: true }).click();
    assert.equal(await f.locator('#count').textContent(), '1'); await failed.close();

    const getterBlocked = await context();
    await getterBlocked.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }); });
    const g = await page(getterBlocked); await g.getByRole('button', { name: 'Keep effects off' }).click();
    await g.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await g.locator('dialog[open]').count(), 0);
    assert.match(await g.locator('.effects-feedback').textContent(), /could not be saved/);
    await getterBlocked.close();

    const lost = await context({}, 'on'); const l = await page(lost);
    await l.locator('canvas').evaluate(canvas => canvas.dispatchEvent(new Event('contextlost')));
    await attr(l, 'data-effects-motion', 'off'); await attr(l, 'data-effects-cursor', 'off');
    assert.equal(await l.getByRole('switch').getAttribute('aria-checked'), 'true'); await lost.close();

    const reduced = await context({ reducedMotion: 'reduce' }); const r = await page(reduced);
    assert.match(await r.locator('.effects-reduced-note').textContent(), /Motion stays off because of your device settings/);
    await r.getByRole('button', { name: 'Turn on effects', exact: true }).click();
    await attr(r, 'data-effects-motion', 'off'); await attr(r, 'data-effects-cursor', 'on');
    assert.equal(await r.locator('canvas').count(), 0);
    await r.emulateMedia({ reducedMotion: 'no-preference' }); await attr(r, 'data-effects-motion', 'on');
    await reduced.close();

    const touch = await context({ isMobile: true, hasTouch: true }, 'on'); const t = await page(touch);
    await attr(t, 'data-effects-cursor', 'off');
    assert.doesNotMatch(await cursor(t, '#action'), /targeting-cursor/); await touch.close();
    for (const width of [320, 390, 430, 768, 1440]) {
      const narrow = await context({ viewport: { width, height: 800 } }); const n = await page(narrow);
      const geometry = await n.locator('.effects-dialog').evaluate(dialog => ({
        left: dialog.getBoundingClientRect().left, right: dialog.getBoundingClientRect().right,
        viewport: window.innerWidth, overflow: document.documentElement.scrollWidth > window.innerWidth,
        targets: [...dialog.querySelectorAll('button')].map(button => button.getBoundingClientRect().height),
      }));
      assert.ok(geometry.left >= 0 && geometry.right <= geometry.viewport);
      assert.equal(geometry.overflow, false); assert.ok(geometry.targets.every(height => height >= 44));
      await narrow.close();
    }
    const still = await context({ javaScriptEnabled: false }, 'on');
    // With JS disabled, init scripts do not run; the server-rendered output is independently still.
    const ssr = await still.newPage(); await ssr.goto(base.href);
    assert.equal((await ssr.getByRole('switch').innerText()).replace(/\s+/g, ' '), 'Effects: Off');
    assert.equal(await ssr.locator('canvas, dialog[open]').count(), 0);
    assert.notEqual(await ssr.locator('html').getAttribute('data-effects-cursor'), 'on');
    await still.close();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
