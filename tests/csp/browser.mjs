import { seedEffectsOff } from '../helpers/effects-consent.mjs';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('./fixture/', import.meta.url));
const astro = fileURLToPath(new URL('../../node_modules/astro/bin/astro.mjs', import.meta.url));
const port = 4611;
const origin = `http://127.0.0.1:${port}`;
const bases = process.env.CSP_TEST_BASE ? [process.env.CSP_TEST_BASE] : ['/', '/palanaeum', '/palanaeum/'];
const browser = await chromium.launch({ headless: true });
try {
  for (const base of bases) {
    const prefix = base.replace(/\/+$/, '');
    const env = { ...process.env, BASE_PATH: base, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port), JWT_SECRET: 'csp-only-disposable-signing-secret-000000000', SESSION_ENCRYPTION_KEY: randomBytes(32).toString('base64'), TORN_LIMIT_MODE: 'single-instance', TORN_CLIENT_IP_MODE: 'shared' };
    const build = spawnSync(process.execPath, [astro, 'build', '--root', root], { env, encoding: 'utf8' });
    assert.equal(build.status, 0, `Fixture build failed: ${(build.stdout + build.stderr).slice(-5000)}`);
    for (const mode of ['report-only', 'enforce']) {
      let logs = '';
      const server = spawn(process.execPath, [fileURLToPath(new URL('../../dist/csp-fixture/server/entry.mjs', import.meta.url))], { env: { ...env, CSP_MODE: mode }, stdio: ['ignore', 'pipe', 'pipe'] });
      server.stdout.on('data', value => { logs = (logs + value).slice(-15000); });
      server.stderr.on('data', value => { logs = (logs + value).slice(-15000); });
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      try {
        await seedEffectsOff(context, base);
        let ready = false;
        for (let attempt = 0; attempt < 100; attempt++) {
          if (server.exitCode !== null) break;
          try { if ((await fetch(`${origin}${prefix}/api/health`)).ok) { ready = true; break; } } catch {}
          await delay(50);
        }
        assert.ok(ready, `Server not ready: ${logs}`);
        await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
        await context.route('**/api/auth/login', route => route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Synthetic login denial', wrongFactionName: 'CSP Fixture Faction' }) }));
        const page = await context.newPage();
        const errors = []; const scriptViolations = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.text().includes('Content Security Policy') && /script/i.test(message.text())) scriptViolations.push(message.text()); });
        const login = await page.goto(`${origin}${prefix}/login`);
        const policyHeader = mode === 'enforce' ? 'content-security-policy' : 'content-security-policy-report-only';
        const policy = (await login.allHeaders())[policyHeader];
        assert.ok(policy, `Actual HTTP CSP header is required (${base} ${mode}, status ${login.status()}, headers ${JSON.stringify(await login.allHeaders())}, logs ${logs})`);
        assert.match(policy, /script-src 'self'[^;]*'sha256-/);
        assert.doesNotMatch(policy.match(/script-src[^;]*/)[0], /unsafe-inline|unsafe-eval/);
        assert.equal((await login.allHeaders())[mode === 'enforce' ? 'content-security-policy-report-only' : 'content-security-policy'], undefined);
        assert.equal(await page.locator('meta[http-equiv="content-security-policy"]').count(), 0, 'No second enforcing meta policy');
        await page.locator('#auth-api-key-input').waitFor();
        const presentationAsset = await page.locator('script[data-effects-key]').getAttribute('src');
        assert.ok(new URL(presentationAsset, origin).pathname.startsWith(`${prefix}/`), 'Pre-paint effects script respects the installation base');
        assert.equal((await context.request.get(new URL(presentationAsset, origin).href)).status(), 200);
        assert.equal(await page.locator('html').getAttribute('data-effects-choice'), 'off');
        assert.equal(await page.getByRole('switch').count(), 1, 'Actual standalone login has one effects integration');
        await page.getByRole('switch').click();
        await page.waitForFunction(() => document.documentElement.dataset.effectsMotion === 'on');
        assert.equal(await page.locator('html').getAttribute('data-effects-choice'), 'on');
        await page.locator('.effects-atmosphere').waitFor({ state: 'attached' });
        const cursorAsset = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--effects-cursor-url').match(/url\(["']?([^"')]+)/)[1]);
        assert.ok(new URL(cursorAsset, origin).pathname.startsWith(`${prefix}/`));
        assert.equal((await context.request.get(new URL(cursorAsset, origin).href)).status(), 200);
        await page.locator('#auth-api-key-input').fill('0123456789abcdef');
        await page.locator('#auth-verify-btn').click();
        await page.getByRole('alert').filter({ hasText: /Membership in Rosharan/ }).waitFor();
        assert.equal(scriptViolations.length, 0, 'Login scripts must hydrate without violations');
        await context.unroute('**/api/auth/login');
        await context.route('**/api/auth/login', route => route.fulfill({ status: 200, contentType: 'application/json',
          headers: { 'Set-Cookie': 'csp_fixture=member; Path=/; HttpOnly; SameSite=Lax' },
          body: JSON.stringify({ id: 714, name: 'CSP fixture member', factionId: 55523, factionName: 'Rosharan Alliance', position: 'Leader' }) }));
        await page.locator('#auth-api-key-input').fill('0123456789abcdef');
        await page.locator('#auth-verify-btn').click();
        await page.waitForURL(`${origin}${prefix}/`);
        const response = await page.goto(`${origin}${prefix}/`);
        assert.equal(response.status(), 200);
        await page.getByRole('link', { name: /Add New Guide/ }).waitFor();
        await page.locator('[data-chart="deviation"] .recharts-wrapper > .recharts-surface').waitFor();
        await page.locator('[data-chart="losses"] .recharts-wrapper > .recharts-surface').waitFor();
        assert.equal(await page.getByRole('switch').count(), 1, 'Authenticated shell has one effects integration');
        await page.getByRole('switch').click();
        await page.waitForFunction(() => document.documentElement.dataset.effectsMotion === 'on');
        await page.locator('.effects-atmosphere').waitFor({ state: 'attached' });
        await page.locator('#script-probe').click();
        assert.equal(await page.locator('#script-result').textContent(), 'working');
        assert.equal(scriptViolations.length, 0, 'Trusted island/chart/processed scripts execute under CSP');
        // Browser executes these only if the received HTTP header permits arbitrary inline code.
        await page.evaluate(() => {
          const script = document.createElement('script'); script.textContent = 'window.cspUnauthorized = true'; document.body.append(script);
          const button = document.createElement('button'); button.id = 'unauthorized-handler'; button.setAttribute('onclick', 'window.cspUnauthorizedHandler = true'); document.body.append(button); button.click();
        });
        await page.waitForTimeout(150);
        assert.equal(await page.evaluate(() => window.cspUnauthorized === true), mode === 'report-only');
        assert.equal(await page.evaluate(() => window.cspUnauthorizedHandler === true), mode === 'report-only');
        assert.ok(scriptViolations.length >= 2, 'Browser observes/rejects injected inline script and handler');
        await page.locator('#guide-query').fill('Guide 14');
        await page.getByRole('button', { name: 'Search guides' }).click();
        await page.waitForURL(url => url.searchParams.get('q') === 'Guide 14');
        assert.equal(await page.locator('article').count(), 1);
        await page.locator('aside').getByRole('link', { name: /Dashboard/ }).click();
        await page.getByRole('heading', { name: 'Navigation works' }).waitFor();
        await page.setViewportSize({ width: 390, height: 844 });
        await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('link', { name: /Guides/ }).click();
        await page.locator('#guide-query').waitFor();
        assert.equal(new URL(page.url()).pathname, `${prefix}/`);
        assert.deepEqual(errors, [], 'No hydration/runtime errors');
        // Chromium posts real violations to the public bounded endpoint, without auth redirection.
        await page.waitForTimeout(150);
        assert.match(logs, /"event":"csp_violation"/);
        assert.doesNotMatch(logs, /cspUnauthorized|0123456789abcdef|script-sample|document-uri/);
        const anonymous = await fetch(`${origin}${prefix}/api/csp-report`, { method: 'POST', headers: { 'Content-Type': 'application/csp-report' }, body: JSON.stringify({ 'csp-report': { 'effective-directive': 'object-src', 'blocked-uri': 'inline', disposition: 'enforce' } }) });
        assert.equal(anonymous.status, 204);
        console.log(JSON.stringify({ base, mode, loginHydrated: true, actualShellEffectsAndCursor: true, clientOnlyControls: true, charts: 2, processedScript: true, guideSearch: true, desktopMobileNavigation: true, unauthorizedInlineExecuted: mode === 'report-only', unauthorizedHandlerExecuted: mode === 'report-only', realRedactedReports: true }));
      } finally {
        await context.close();
        if (server.exitCode === null) { server.kill('SIGTERM'); await once(server, 'exit'); }
      }
    }
  }
} finally { await browser.close(); }
