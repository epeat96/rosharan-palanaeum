import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { isolatedDevServer } from '../helpers/isolated-dev-server.mjs';

const enabled = process.env.LOADING_MOTION_BROWSER === '1';
const session = { id: 999, name: 'Archive fixture', factionId: 55523, position: 'Leader', hasCredential: true, can_edit_guides: true, can_manage_reports: true, can_manage_payouts: true, can_manage_permissions: true };
const dashboard = { faction: { id: 55523, name: 'Rosharan Alliance' }, roster: { state: 'fresh', source: 'synthetic fixture', updatedAt: Date.now(), retryAt: null, counts: { members: 12, online: 4, hospitalized: 2 } }, library: { state: 'ready', reports: [], guides: [{ slug: 'field-manual', title: 'Field manual', updatedAt: Date.now() }] } };
const font = readFileSync(new URL('../../node_modules/playwright-core/lib/vite/recorder/assets/codicon-DCmgc-ay.ttf', import.meta.url));
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

for (const base of process.env.LOADING_MOTION_ROOT_ONLY === '1' ? ['/'] : ['/', '/palanaeum/']) {
  test(`actual PageLoading coordinates saved effects and hidden content fonts at ${base}`, { skip: !enabled, timeout: 180_000 }, async t => {
    const server = await isolatedDevServer(fileURLToPath(new URL('./fixture/', import.meta.url)), { ...process.env, READINESS_BASE: base });
    const browser = await chromium.launch();
    const prefix = base.replace(/\/$/, '');
    const errors: string[] = [];
    async function fixture({ effects = 'off', reducedMotion = 'no-preference', scene, fonts, future, data, island, fontPath, fontFailure = false }: {
      effects?: string; reducedMotion?: 'reduce' | 'no-preference'; scene?: ReturnType<typeof deferred>;
      fonts?: ReturnType<typeof deferred>; future?: ReturnType<typeof deferred>; data?: ReturnType<typeof deferred>; island?: ReturnType<typeof deferred>; fontPath?: string; fontFailure?: boolean;
    } = {}) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion });
      await context.addInitScript(({ key, effects }) => {
        localStorage.setItem(key, effects);
        const observed: string[] = [], animated: string[] = [];
        Object.assign(window, { entranceObserved: observed, entranceAnimated: animated });
        const observe = IntersectionObserver.prototype.observe;
        IntersectionObserver.prototype.observe = function (element) {
          if (element.hasAttribute('data-motion-panel')) observed.push(element.id);
          return observe.call(this, element);
        };
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (...args) {
          if (this.hasAttribute('data-motion-panel')) animated.push(this.id);
          return animate.apply(this, args);
        };
      }, { key: `rosharan-effects:v1:${prefix || '/'}`, effects });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      page.on('pageerror', error => errors.push(error.message));
      const fontRequested = deferred(), futureRequested = deferred(), dataRequested = deferred(), islandRequested = deferred();
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: `
          @font-face { font-family: 'EB Garamond'; src: url('${server.origin}${prefix}/hidden-prose.ttf'); font-weight: 100 900; }
          @font-face { font-family: 'Cinzel'; src: url('${server.origin}${prefix}/hidden-heading.ttf'); font-weight: 100 900; }
          @font-face { font-family: CommittedFixture; src: url('${server.origin}${prefix}/hidden-committed.ttf'); }
          @font-face { font-family: FutureUnused; src: url('${server.origin}${prefix}/unused.ttf'); }
          .dashboard-next .dashboard-links { font-family: CommittedFixture !important; }
        ` });
        if (url.origin !== server.origin) return route.abort();
        if (url.pathname.endsWith('/dashboard/Dashboard.tsx')) {
          islandRequested.resolve(); await island?.promise;
        }
        if (url.pathname.endsWith('.ttf')) {
          assert.equal(url.pathname.endsWith('/unused.ttf'), false, 'Unused future faces must not extend startup');
          if (url.pathname.endsWith('/future.ttf')) { futureRequested.resolve(); await future?.promise; }
          if (fontPath && url.pathname.endsWith(fontPath)) {
            fontRequested.resolve(); await fonts?.promise;
            if (fontFailure) return route.abort();
          }
          return route.fulfill({ contentType: 'font/ttf', body: font });
        }
        if (url.pathname.endsWith('.webp')) await scene?.promise;
        if (url.pathname === `${prefix}/api/users/me`) return route.fulfill({ json: session });
        if (url.pathname === `${prefix}/api/dashboard`) {
          dataRequested.resolve(); await data?.promise;
          return route.fulfill({ json: dashboard });
        }
        assert.equal(url.pathname.startsWith(`${prefix}/api/`), false, 'No unowned API or mutation');
        return route.continue();
      });
      return { context, page, fontRequested, futureRequested, dataRequested, islandRequested };
    }
    try {
      await server.start();
      for (const recovery of ['ready', 'manual', 'timeout']) await t.test(`saved On discovers hydrated hidden panels after ${recovery}`, async () => {
        const scene = deferred();
        const { context, page } = await fixture({ effects: 'on', scene });
        try {
          if (recovery === 'timeout') await page.clock.install();
          await page.goto(`${server.origin}${base}`, { waitUntil: 'domcontentloaded' });
          await page.waitForFunction(() => document.documentElement.dataset.effectsMotion === 'on' && [...document.querySelectorAll('astro-island')].every(el => !el.hasAttribute('ssr')));
          assert.equal(await page.locator('[data-page-content]').isVisible(), false);
          await page.evaluate(async () => {
            const content = document.querySelector('[data-page-content]')!;
            for (let i = 5; i >= 0; i--) {
              const panel = document.createElement('section');
              panel.id = `motion-${i}`; panel.dataset.motionPanel = ''; panel.dataset.effectsEntrance = '';
              panel.style.height = '460px'; panel.textContent = `Already hydrated section ${i}`;
              content.prepend(panel);
            }
            await new Promise(resolve => requestAnimationFrame(resolve));
          });
          if (recovery === 'manual') await page.getByRole('button', { name: 'Show available content' }).click();
          else if (recovery === 'timeout') await page.clock.runFor(15001);
          else scene.resolve();
          await page.locator(`[data-page-loading][data-state="${recovery === 'ready' ? 'ready' : 'recovered'}"]`).waitFor();
          const belowFold = await page.locator('[data-motion-panel]').evaluateAll(elements => elements.filter(el => el.getBoundingClientRect().top >= innerHeight).map(el => el.id));
          assert.ok(belowFold.length >= 4);
          if (recovery === 'timeout') await page.clock.resume();
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          assert.deepEqual(await page.evaluate(() => (window as any).entranceObserved), belowFold, 'Reveal registers unread panels without an Effects restart');
          for (const id of belowFold) {
            await page.locator(`#${id}`).scrollIntoViewIfNeeded();
            await page.waitForFunction(id => (window as any).entranceAnimated.includes(id), id);
          }
          await page.locator('#motion-0').scrollIntoViewIfNeeded();
          assert.equal(await page.evaluate(() => (window as any).entranceAnimated.includes('motion-0')), false, 'Read content never reanimates');
          // A finish event is one-shot; text ticks and repeat events cannot rescan the document.
          assert.equal(await page.evaluate(async () => {
            let scans = 0; const query = document.querySelectorAll.bind(document);
            document.querySelectorAll = ((...args: any[]) => { scans++; return query(...args as [string]); }) as typeof document.querySelectorAll;
            for (let i = 0; i < 20; i++) document.querySelector('#motion-0')!.firstChild!.textContent = String(i);
            document.querySelector('[data-page-loading]')!.dispatchEvent(new Event('archive:loading-finish', { bubbles: true }));
            await new Promise(resolve => requestAnimationFrame(resolve));
            return scans;
          }), 0);
          await page.getByRole('switch').click();
          await page.waitForFunction(() => document.documentElement.dataset.effectsMotion === 'off');
          assert.equal(await page.locator('[data-motion-panel]').evaluateAll(elements => elements.some(el => el.getAnimations().length)), false);
          assert.deepEqual(await page.evaluate(async () => {
            (window as any).entranceObserved.length = 0;
            const gate = document.createElement('div');
            gate.dataset.pageLoading = ''; gate.dataset.state = 'loading';
            gate.innerHTML = '<div data-page-content><section id="after-stop" data-motion-panel data-effects-entrance style="margin-top:3000px;height:100px">After stop</section></div>';
            document.querySelector('main')!.append(gate);
            await new Promise(resolve => requestAnimationFrame(resolve));
            gate.dataset.state = 'ready'; gate.dispatchEvent(new Event('archive:loading-finish'));
            await new Promise(resolve => requestAnimationFrame(resolve));
            return (window as any).entranceObserved;
          }), [], 'Effects Off disconnects both reveal listeners and subtree observers');
        } finally { scene.resolve(); await context.close(); }
      });
      for (const [path, selector, face, late] of [
        ['/guides/field-manual', '.prose-guide', 'EB Garamond', false],
        ['/login', '#login-title', 'Cinzel', false],
        ['/tools/dashboard', '.dashboard-next .dashboard-links', 'CommittedFixture', true],
      ] as const) for (const failure of [false, true]) await t.test(`${face} hidden ${late ? 'committed island' : 'initial content'} font ${failure ? 'failure settles' : 'delays reveal'}`, async () => {
        const fonts = deferred(), data = deferred(), island = deferred();
        const { context, page, fontRequested, dataRequested, islandRequested } = await fixture({ fonts, data, island: late ? island : undefined, fontPath: late ? '/hidden-committed.ttf' : path === '/login' ? '/hidden-heading.ttf' : '/hidden-prose.ttf', fontFailure: failure });
        try {
          await page.goto(`${server.origin}${prefix}${path}`, { waitUntil: 'domcontentloaded' });
          if (late) {
            await islandRequested.promise;
            assert.equal(await page.locator(selector).count(), 0, 'Font consumer is not in the initial DOM');
            await page.evaluate(() => document.fonts.ready);
            island.resolve();
            await dataRequested.promise;
            data.resolve();
          }
          await page.locator(selector).waitFor({ state: 'attached' });
          // If readiness ignores hidden-only fonts it reveals before requesting them.
          await fontRequested.promise;
          assert.equal(await page.locator('[data-page-content]').isVisible(), false, 'Actual hidden font load participates before reveal');
          assert.equal(await page.locator('[data-page-loading]').getAttribute('data-state'), 'loading');
          const input = path === '/login' ? await page.getByLabel('Torn API key', { exact: true }).elementHandle() : null;
          fonts.resolve();
          await page.locator('[data-page-loading][data-state="ready"]').waitFor();
          assert.equal(await page.locator(selector).isVisible(), true);
          if (!failure) assert.equal(await page.evaluate(face => [...document.fonts].find(font => font.family.replaceAll(/['"]/g, '') === face)?.status, face), 'loaded');
          assert.equal(await page.evaluate(() => [...document.fonts].find(font => font.family === 'FutureUnused')?.status), 'unloaded');
          if (path === '/login') {
            assert.equal(await input!.evaluate(element => element === document.querySelector('#auth-api-key-input')), true, 'Preflight preserves the original form element');
            await page.getByLabel('Torn API key', { exact: true }).fill('synthetic-not-submitted');
            assert.equal(await page.getByLabel('Torn API key', { exact: true }).inputValue(), 'synthetic-not-submitted');
          }
        } finally { island.resolve(); data.resolve(); fonts.resolve(); await context.close(); }
      });
      await t.test('unrelated font work started after preflight cannot extend the initial batch', async () => {
        const fonts = deferred(), future = deferred();
        const { context, page, fontRequested, futureRequested } = await fixture({ fonts, future, fontPath: '/hidden-prose.ttf' });
        try {
          await page.goto(`${server.origin}${prefix}/guides/field-manual`, { waitUntil: 'domcontentloaded' });
          await fontRequested.promise;
          await page.evaluate(url => {
            const face = new FontFace('LateFuture', `url('${url}')`);
            document.fonts.add(face); void face.load();
          }, `${server.origin}${prefix}/future.ttf`);
          await futureRequested.promise;
          fonts.resolve();
          await page.locator('[data-page-loading][data-state="ready"]').waitFor();
          assert.equal(await page.evaluate(() => [...document.fonts].find(face => face.family === 'LateFuture')?.status), 'loading');
        } finally { fonts.resolve(); future.resolve(); await context.close(); }
      });
      await t.test('manual recovery aborts a pending font preflight and late font completion cannot reopen it', async () => {
        const fonts = deferred();
        const { context, page, fontRequested } = await fixture({ fonts, fontPath: '/hidden-prose.ttf' });
        try {
          await page.goto(`${server.origin}${prefix}/guides/field-manual`, { waitUntil: 'domcontentloaded' });
          await fontRequested.promise;
          await page.getByRole('button', { name: 'Show available content' }).click();
          await page.locator('[data-page-loading][data-state="recovered"]').waitFor();
          assert.equal(await page.locator('.prose-guide').isVisible(), true);
          fonts.resolve(); await page.evaluate(() => document.fonts.ready);
          assert.equal(await page.locator('[data-page-loading]').getAttribute('data-state'), 'recovered');
        } finally { fonts.resolve(); await context.close(); }
      });
      for (const options of [{ effects: 'off' }, { effects: 'on', reducedMotion: 'reduce' as const }]) await t.test(`reveal honors ${options.reducedMotion ? 'reduced motion' : 'Effects Off'}`, async () => {
        const scene = deferred(); const { context, page } = await fixture({ ...options, scene });
        try {
          await page.goto(`${server.origin}${base}`, { waitUntil: 'domcontentloaded' });
          await page.locator('[data-effects-ready="true"]').waitFor();
          await page.evaluate(() => { const panel = document.createElement('section'); panel.dataset.motionPanel = ''; panel.dataset.effectsEntrance = ''; panel.id = 'quiet'; document.querySelector('[data-page-content]')!.append(panel); });
          scene.resolve();
          await page.locator('[data-page-loading][data-state="ready"]').waitFor();
          assert.deepEqual(await page.evaluate(() => (window as any).entranceObserved), []);
        } finally { scene.resolve(); await context.close(); }
      });
      await t.test('no-JavaScript library, prose and login remain available', async () => {
        const context = await browser.newContext({ javaScriptEnabled: false });
        await context.route('**/*', route => new URL(route.request().url()).origin === server.origin ? route.continue() : route.abort());
        try {
          const page = await context.newPage();
          for (const [path, selector] of [['/', '#guide-query'], ['/guides/field-manual', '.prose-guide'], ['/login', '#auth-api-key-input']]) {
            await page.goto(`${server.origin}${prefix}${path}`);
            assert.equal(await page.locator(selector).isVisible(), true);
            assert.equal(await page.locator('[data-page-placeholder]').isVisible(), false);
          }
        } finally { await context.close(); }
      });
      assert.deepEqual(errors, []);
    } finally { await browser.close(); await server.close(); }
  });
}
