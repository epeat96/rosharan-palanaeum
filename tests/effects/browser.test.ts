import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

// This fixture runs real Astro components and their bundled controllers, without
// authentication/database fixtures or adding a test route to the application.
for (const base of ['/', '/palanaeum/']) test(`background controls and eligible motion at ${base}`, {
  skip: process.env.EFFECTS_BROWSER !== '1', timeout: 120_000,
}, async t => {
  const root = resolve('.');
  const fixture = await mkdtemp(join(root, '.effects-browser-'));
  const astro = join(root, 'node_modules/.bin/astro');
  const dependencies = await realpath(join(root, 'node_modules'));
  const port = base === '/' ? 4537 : 4538;
  let started = false;
  const browser = await chromium.launch({ headless: true });
  try {
    await mkdir(join(fixture, 'src/pages'), { recursive: true });
    await writeFile(join(fixture, 'package.json'), '{"type":"module"}');
    await writeFile(join(fixture, 'astro.config.mjs'), `import config from ${JSON.stringify(pathToFileURL(join(root, 'astro.config.mjs')).href)}; export default {...config, root: ${JSON.stringify(root)}, srcDir: ${JSON.stringify(join(fixture, "src"))}, base: ${JSON.stringify(base)}, devToolbar: {enabled: false}, vite: {...config.vite, server: {fs: {allow: [${JSON.stringify(root)}, ${JSON.stringify(dependencies)}]}}}};`);
    const background = `import BackgroundView from '${root}/src/components/effects/BackgroundView.astro';`;
    const imports = `---\nimport '${root}/src/styles/global.css';\nimport '${root}/src/styles/app-shell.css';\nimport EffectsHead from '${root}/src/components/effects/EffectsHead.astro';\nimport EffectsExperience from '${root}/src/components/effects/EffectsExperience';\nimport ArchiveBackdrop from '${root}/src/components/ArchiveBackdrop.astro';\nimport AuthGate from '${root}/src/components/AuthGate';\n${background}\n---\n`;
    const head = '<head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><EffectsHead /></head>';
    const header = '<header class="app-header"><span>Archive fixture</span><div class="app-effects"><EffectsExperience client:load /></div><span data-background-view-slot></span></header>';
    const control = '<BackgroundView />';
    const panels = Array.from({ length: 8 }, (_, i) => `<section class="theme-panel" style="min-height:320px;padding:24px" data-fixture-panel="${i}"><h2>Archive section ${i}</h2><p>Readable archive content.</p><button type="button" class="btn">Inspect section ${i}</button></section>`).join('');
    const doc = `${imports}<html lang="en" data-theme="rosharan">${head}<body class="archive-shell">${control}<ArchiveBackdrop scene="dashboard"/><div class="app-content">${header}<main id="main-content" tabindex="-1"><form class="theme-panel"><label>Fixture input<input name="note" class="input"/></label><button type="button" class="btn">Stable form</button></form><table class="table"><tbody><tr><td>Stable data</td><td><button type="button" class="btn">Stable row</button></td></tr></tbody></table>${panels}</main><footer>Archive footer</footer></div><nav><a href="${base}login">Sign in</a></nav><button id="pre-inert" inert aria-hidden="true">Previously inert</button></body></html>`;
    const login = `${imports}<html lang="en" data-theme="rosharan">${head}<body class="archive-shell archive-login">${control}<ArchiveBackdrop scene="sign-in"/>${header}<AuthGate client:load /></body></html>`;
    await writeFile(join(fixture, 'src/pages/index.astro'), doc);
    await writeFile(join(fixture, 'src/pages/login.astro'), login);
    execFileSync(astro, ['dev', '--background', '--host', '127.0.0.1', '--port', String(port)], { cwd: fixture, stdio: 'pipe' });
    started = true;
    const origin = `http://127.0.0.1:${port}`;
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(key => localStorage.setItem(key, 'off'), `rosharan-effects:v1:${base === '/' ? '/' : '/palanaeum'}`);
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6000);
    await page.goto(`${origin}${base}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.locator('[data-effects-ready="true"]').waitFor();

    await t.test('eye hides chrome, blocks keyboard access, and restores focus/scroll with Escape', async () => {
      const eye = page.getByRole('button', { name: 'View background', exact: true });
      await eye.waitFor();
      assert.equal(await page.locator('[data-background-view-slot] button').count(), 1);
      await page.evaluate(() => { scrollTo(0, 600); });
      await eye.focus(); // Browser focus may scroll the trigger into view; capture afterward.
      await page.evaluate(() => scrollTo(0, 600));
      await page.keyboard.press('Enter');
      const restore = page.getByRole('button', { name: 'Restore interface', exact: true });
      await restore.waitFor();
      assert.equal(await restore.evaluate(el => el === document.activeElement), true);
      assert.equal(await page.locator('.app-content').evaluate(el => (el as HTMLElement).inert), true);
      assert.equal(await page.locator('.app-content').getAttribute('aria-hidden'), 'true');
      assert.equal(await page.locator('main').isVisible(), false);
      assert.equal(await page.locator('.archive-backdrop img').isVisible(), true);
      assert.equal(await page.locator('.archive-backdrop').evaluate(el => getComputedStyle(el, '::after').opacity), '0');
      if (process.env.EFFECTS_SCREENSHOTS) await page.screenshot({ path: join(process.env.EFFECTS_SCREENSHOTS, `background-${base === '/' ? 'root' : 'subpath'}.png`) });
      await page.keyboard.press('Tab');
      assert.equal(await restore.evaluate(el => el === document.activeElement), true);
      await page.evaluate(() => { const node = document.createElement('button'); node.id = 'late-ui'; node.textContent = 'Late UI'; document.body.append(node); });
      await page.waitForFunction(() => (document.getElementById('late-ui') as HTMLElement)?.inert);
      assert.equal(await page.locator('#late-ui').isVisible(), false);
      await page.keyboard.press('Escape');
      assert.equal(await eye.evaluate(el => el === document.activeElement), true);
      assert.equal(await page.evaluate(() => scrollY), 600);
      assert.equal(await page.locator('.app-content').evaluate(el => (el as HTMLElement).inert), false);
      assert.equal(await page.locator('.app-content').getAttribute('aria-hidden'), null);
      assert.equal(await page.locator('#pre-inert').evaluate(el => (el as HTMLElement).inert), true);
      assert.equal(await page.locator('#late-ui').evaluate(el => (el as HTMLElement).inert), false);
    });

    await t.test('motion reacts to pointer/click/scroll and immediately stops for off/reduced/hidden states', async () => {
      await page.evaluate(() => scrollTo(0, 0));
      await page.getByRole('switch', { name: 'Effects: Off' }).click();
      await page.waitForFunction(() => document.documentElement.dataset.effectsMotion === 'on');
      await page.mouse.move(1100, 300);
      await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--effects-parallax-x') !== '');
      await page.getByRole('button', { name: 'Inspect section 0', exact: true }).click();
      assert.ok(await page.getByRole('button', { name: 'Inspect section 0', exact: true }).evaluate(el => el.getAnimations().length) > 0);
      await page.locator('[data-fixture-panel="5"]').scrollIntoViewIfNeeded();
      await page.waitForFunction(() => !!document.querySelector('[data-fixture-panel="5"]')?.getAnimations().length);
      await page.locator('form').scrollIntoViewIfNeeded();
      const before = await page.locator('form').boundingBox();
      await page.getByRole('button', { name: 'Stable form' }).hover();
      assert.deepEqual(await page.locator('form').boundingBox(), before);
      assert.equal(await page.locator('table').evaluate(el => getComputedStyle(el).transform), 'none');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForFunction(() => document.documentElement.dataset.effectsMotion === 'off');
      assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--effects-parallax-x')), '');
      assert.equal(await page.locator('.effects-atmosphere').count(), 0);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForFunction(() => document.documentElement.dataset.effectsMotion === 'on');
      await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
      await page.waitForFunction(() => document.documentElement.dataset.effectsMotion === 'off');
      assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--effects-parallax-x')), '');
      await page.evaluate(() => { delete (document as unknown as {hidden?: boolean}).hidden; document.dispatchEvent(new Event('visibilitychange')); });
      await page.getByRole('switch', { name: 'Effects: On' }).click();
      await page.waitForFunction(() => document.documentElement.dataset.effectsMotion === 'off');
      await page.mouse.move(300, 350);
      assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--effects-parallax-x')), '');
    });

    await t.test('dynamic panels enter without rescanning the document for text ticks or subtree additions', async () => {
      await page.evaluate(() => scrollTo(0, 0));
      await page.getByRole('switch', { name: 'Effects: Off' }).click();
      await page.waitForFunction(() => document.documentElement.dataset.effectsMotion === 'on');
      const scans = await page.evaluate(async () => {
        let count = 0;
        const query = document.querySelectorAll;
        document.querySelectorAll = function (this: Document, ...args: Parameters<typeof query>) { count++; return query.apply(this, args); } as typeof query;
        try {
          const target = document.getElementById('main-content')!;
          target.append(document.createTextNode('Fresh snapshot tick'));
          const panel = document.createElement('section'); panel.className = 'theme-panel'; panel.id = 'late-panel'; panel.textContent = 'New archive panel'; panel.style.minHeight = '300px';
          target.append(panel);
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          return count;
        } finally { document.querySelectorAll = query; }
      });
      assert.equal(scans, 0, 'live text/subtree changes must not query the entire report DOM');
      await page.locator('#late-panel').scrollIntoViewIfNeeded();
      await page.waitForFunction(() => !!document.getElementById('late-panel')?.getAnimations().length);
      await page.getByRole('switch', { name: 'Effects: On' }).click();
      await page.waitForFunction(() => document.documentElement.dataset.effectsMotion === 'off');
    });

    await t.test('mobile login is inert in background view and returns with its form value intact', async () => {
      await page.setViewportSize({ width: 320, height: 740 });
      await page.goto(`${origin}${base}login`, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.locator('[data-effects-ready="true"]').waitFor();
      await page.getByLabel('Torn API key').fill('disposable-test-value');
      await page.getByRole('button', { name: 'View background', exact: true }).click();
      assert.equal(await page.locator('main').isVisible(), false);
      assert.equal(await page.locator('main').evaluate(el => !!el.closest('[inert]')), true);
      const restore = page.getByRole('button', { name: 'Restore interface', exact: true });
      const box = await restore.boundingBox(); assert.ok(box && box.width >= 44 && box.height >= 44);
      await restore.click();
      assert.equal(await page.getByLabel('Torn API key').inputValue(), 'disposable-test-value');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    });

    await t.test('enlarged text keeps the eye and Effects control separate at mobile/desktop widths', async () => {
      for (const width of [320, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate(() => document.documentElement.style.fontSize = '200%');
        const eye = await page.getByRole('button', { name: 'View background', exact: true }).boundingBox();
        const effects = await page.getByRole('switch').boundingBox();
        assert.ok(eye && effects);
        assert.ok(eye.x >= effects.x + effects.width || effects.x >= eye.x + eye.width || eye.y >= effects.y + effects.height || effects.y >= eye.y + eye.height);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      }
      await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
      await page.setViewportSize({ width: 320, height: 740 });
      if (process.env.EFFECTS_SCREENSHOTS) await page.screenshot({ path: join(process.env.EFFECTS_SCREENSHOTS, `login-${base === '/' ? 'root' : 'subpath'}-320.png`), fullPage: true });
    });

    await t.test('saved On label renders before delayed hydration and does not change width when ready', async () => {
      const delayed = await browser.newContext();
      let release!: () => void;
      const hydration = new Promise<void>(resolve => { release = resolve; });
      try {
        await delayed.addInitScript(key => localStorage.setItem(key, 'on'), `rosharan-effects:v1:${base === '/' ? '/' : '/palanaeum'}`);
        await delayed.route('**/*', async route => {
          if (new URL(route.request().url()).origin !== origin) return route.abort();
          if (route.request().url().includes('EffectsExperience')) await hydration;
          return route.continue();
        });
        const visit = await delayed.newPage();
        await visit.goto(`${origin}${base}`, { waitUntil: 'domcontentloaded' });
        await visit.waitForFunction(() => document.documentElement.dataset.effectsChoice === 'on');
        assert.equal(await visit.locator('[data-effects-ready="false"]').count(), 1);
        assert.equal(await visit.locator('.effects-state-on').isVisible(), true);
        assert.equal(await visit.locator('.effects-state-off').isVisible(), false);
        const width = await visit.getByRole('switch').evaluate(el => el.getBoundingClientRect().width);
        release();
        await visit.locator('[data-effects-ready="true"]').waitFor();
        assert.equal(await visit.getByRole('switch', { name: 'Effects: On' }).evaluate(el => el.getBoundingClientRect().width), width);
        await visit.waitForFunction(() => document.documentElement.dataset.effectsMotion === 'on');
        await visit.getByRole('button', { name: 'View background', exact: true }).click();
        assert.equal(await visit.evaluate(() => getComputedStyle(document.documentElement).cursor), 'auto');
        assert.equal(await visit.locator('.effects-atmosphere').isVisible(), false);
        await visit.getByRole('button', { name: 'Restore interface', exact: true }).click();
      } finally { release(); await delayed.close(); }
    });

    await t.test('touch devices keep the scene still under pointer input while retaining eligible entrances', async () => {
      const touch = await browser.newContext({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 740 } });
      try {
        await touch.addInitScript(key => localStorage.setItem(key, 'on'), `rosharan-effects:v1:${base === '/' ? '/' : '/palanaeum'}`);
        const visit = await touch.newPage();
        await visit.goto(`${origin}${base}`, { waitUntil: 'domcontentloaded' });
        await visit.waitForFunction(() => document.documentElement.dataset.effectsMotion === 'on');
        await visit.mouse.move(250, 300);
        assert.equal(await visit.evaluate(() => document.documentElement.style.getPropertyValue('--effects-parallax-x')), '');
        assert.equal(await visit.locator('.archive-backdrop picture').evaluate(el => getComputedStyle(el).transform), 'none');
        assert.equal(await visit.evaluate(() => document.documentElement.dataset.effectsCursor), 'off');
      } finally { await touch.close(); }
    });

    await t.test('first-visit consent with blocked storage stays actionable and prevents background entry', async () => {
      const blocked = await browser.newContext({ viewport: { width: 320, height: 740 } });
      try {
        await blocked.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw Error('blocked'); } }));
        const visit = await blocked.newPage();
        await visit.goto(`${origin}${base}login`, { waitUntil: 'domcontentloaded' });
        await visit.getByRole('button', { name: 'Keep effects off', exact: true }).waitFor();
        await visit.locator('[data-background-open]').evaluate(el => (el as HTMLButtonElement).click());
        assert.equal(await visit.getByRole('button', { name: 'Restore interface', exact: true }).isVisible(), false);
        await visit.getByRole('button', { name: 'Keep effects off', exact: true }).click();
        await visit.getByRole('button', { name: 'View background', exact: true }).click();
        await visit.getByRole('button', { name: 'Restore interface', exact: true }).click();
        await visit.getByLabel('Torn API key').fill('still-actionable');
        assert.equal(await visit.getByLabel('Torn API key').inputValue(), 'still-actionable');
        assert.equal(await visit.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      } finally { await blocked.close(); }
    });

    await t.test('no JavaScript leaves content and art visible without a dead eye control', async () => {
      const noJs = await browser.newContext({ javaScriptEnabled: false });
      try {
        const visit = await noJs.newPage();
        await visit.goto(`${origin}${base}`, { waitUntil: 'domcontentloaded' });
        assert.equal(await visit.getByText('Archive section 0', { exact: true }).isVisible(), true);
        assert.equal(await visit.locator('.archive-backdrop img').isVisible(), true);
        assert.equal(await visit.getByRole('button', { name: 'View background', exact: true }).isVisible(), false);
      } finally { await noJs.close(); }
    });

    await t.test('native modal blocks entry and a new modal safely exits background mode', async () => {
      await page.evaluate(() => { const dialog = document.createElement('dialog'); dialog.innerHTML = '<button>Close fixture modal</button>'; document.body.append(dialog); dialog.showModal(); });
      await page.locator('[data-background-open]').evaluate(el => (el as HTMLButtonElement).click());
      assert.equal(await page.getByRole('button', { name: 'Restore interface', exact: true }).isVisible(), false);
      await page.evaluate(() => document.querySelector('dialog[open]')?.remove());
      await page.getByRole('button', { name: 'View background', exact: true }).click();
      await page.evaluate(() => { const dialog = document.createElement('dialog'); dialog.innerHTML = '<button>New modal</button>'; document.body.append(dialog); dialog.showModal(); });
      await page.waitForFunction(() => document.documentElement.dataset.backgroundView !== 'on');
      assert.equal(await page.getByRole('button', { name: 'New modal' }).isVisible(), true);
      await page.evaluate(() => document.querySelector('dialog[open]')?.remove());
    });

    await t.test('controller disconnection restores UI and reconnection installs exactly one usable eye', async () => {
      await page.getByRole('button', { name: 'View background', exact: true }).click();
      const detached = await page.evaluateHandle(() => { const host = document.querySelector('archive-background-view')!; host.remove(); return host; });
      assert.equal(await page.locator('main').isVisible(), true);
      assert.equal(await page.locator('main').evaluate(el => !!el.closest('[inert]')), false);
      assert.equal(await page.locator('[data-background-open]').count(), 0);
      await detached.evaluate(host => document.body.append(host));
      const eye = page.getByRole('button', { name: 'View background', exact: true });
      await eye.waitFor();
      assert.equal(await page.locator('[data-background-open]').count(), 1);
      await eye.click();
      await page.keyboard.press('Escape');
      assert.equal(await eye.evaluate(el => el === document.activeElement), true);
      await detached.dispose();
    });
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
    if (started) execFileSync(astro, ['dev', 'stop'], { cwd: fixture, stdio: 'pipe' });
    await rm(fixture, { recursive: true, force: true });
  }
});
