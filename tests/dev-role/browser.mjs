// Run only through run-browser.mjs against its ephemeral synthetic fixture.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const base = new URL(process.env.ROLE_BROWSER_URL);
assert.equal(base.hostname, '127.0.0.1');
assert.equal(base.protocol, 'http:');
assert.ok(Number(base.port) > 1024 && Number(base.port) !== 4321);
const production = process.env.ROLE_BROWSER_PRODUCTION === '1';
const evidence = process.env.ROLE_BROWSER_EVIDENCE;
const url = path => new URL(base.pathname.replace(/\/$/, '') + path, base.origin).href;
const scope = base.pathname === '/' ? 'root' : 'subpath';
const browser = await chromium.launch({ headless: true });
const errors = [];
let cases = 0;
async function context(options = {}, authenticated = true) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, ...options });
  await ctx.route('**/*', route => new URL(route.request().url()).origin === base.origin ? route.continue() : route.abort());
  await ctx.addInitScript(key => localStorage.setItem(key, 'off'), `rosharan-effects:v1:${base.pathname.replace(/\/+$/, '') || '/'}`);
  if (authenticated) await ctx.addCookies([{ name: 'rosharan_jwt', value: 'synthetic-role-browser', url: base.href, httpOnly: true, sameSite: 'Strict' }]);
  return ctx;
}
async function capabilities(ctx, position, manages) {
  const response = await ctx.request.get(url('/api/users/me'));
  assert.equal(response.status(), 200);
  const body = await response.json();
  assert.equal(body.id, 123); assert.equal(body.factionId, 55523); assert.equal(body.name, 'Synthetic Commander');
  assert.equal(body.position, position);
  for (const key of ['can_manage_reports', 'can_manage_payouts']) assert.equal(body[key], ['Commander','Lord Commander','Leader','Co-leader'].includes(position), key);
  for (const key of ['can_manage_permissions','can_edit_guides']) assert.equal(body[key], manages, key);
  assert.equal('key' in body, false); assert.equal('actualAuth' in body, false);
  if (production) assert.equal('devRole' in body, false);
  else assert.equal(body.devRole.actualPosition, 'Commander');
  return body;
}
async function protectedRoutes(ctx, allowed) {
  assert.equal((await ctx.request.get(url('/admin'))).status(), allowed ? 200 : 403);
  // The real handler performs fresh authentication and authorization before body
  // validation: 400 proves Leader passed that gate; 403 proves Member did not.
  assert.equal((await ctx.request.post(url('/api/guides'), { data: {}, headers: { Origin: base.origin } })).status(), allowed ? 400 : 403);
}
async function screen(page, position) {
  await page.getByRole('heading', { name: 'Role testing', exact: true }).waitFor();
  assert.equal(await page.locator('dt:has-text("Actual session role") + dd').innerText(), 'Commander');
  assert.equal(await page.locator('dt:has-text("Effective role") + dd').innerText(), position);
  assert.equal(await page.locator('.dev-role-notice strong').innerText(), position);
  assert.equal(await page.getByRole('link', { name: 'Admin', exact: true }).count(), position === 'Leader' ? 1 : 0);
  assert.equal(await page.locator('form').getAttribute('action'), base.pathname.replace(/\/$/, '') + '/api/dev/role');
}
async function choose(page, role, position) {
  await page.getByLabel('Effective role for local testing').selectOption(role);
  const posted = page.waitForResponse(response => response.url() === url('/api/dev/role') && response.request().method() === 'POST');
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.getByRole('button', { name: 'Apply role', exact: true }).click()]);
  const response = await posted;
  assert.equal(response.status(), 303);
  assert.equal(response.headers().location, base.pathname.replace(/\/$/, '') + '/dev/roles');
  await page.waitForLoadState('domcontentloaded');
  await screen(page, position);
}
try {
  if (production) {
    for (const authenticated of [false, true]) {
      const ctx = await context({}, authenticated);
      await ctx.addCookies([{ name: 'rosharan_dev_role', value: 'Leader', url: base.href }]);
      for (const path of ['/dev/roles', '/dev/roles/', '/api/dev/role', '/api/dev/role/']) {
        const response = await ctx.request.get(url(path), { maxRedirects: 0 });
        assert.equal(response.status(), 404); assert.equal(response.headers().location, undefined);
      }
      assert.equal((await ctx.request.post(url('/api/dev/role'), { data: { role: 'Leader' }, headers: { Origin: base.origin } })).status(), 404);
      if (authenticated) {
        await capabilities(ctx, 'Commander', false); await protectedRoutes(ctx, false);
        const page = await ctx.newPage(); await page.goto(base.href);
        assert.equal(await page.locator('.dev-role-notice').count(), 0);
        assert.equal(await page.getByRole('link', { name: 'Dev tools', exact: true }).count(), 0);
      } else assert.equal((await ctx.request.get(url('/api/users/me'))).status(), 401);
      await ctx.close(); cases++;
    }
  } else {
    const anonymous = await context({}, false);
    for (const path of ['/dev/roles', '/api/dev/role']) {
      const response = await anonymous.request.get(url(path), { maxRedirects: 0 });
      assert.equal(response.status(), path === '/dev/roles' ? 302 : 401);
      // A remote Host is an IP so Vite's DNS-rebinding guard permits the
      // request through to our real middleware, which must hide the routes.
      const remote = await anonymous.request.get(url(path), { headers: { Host: '192.0.2.1' }, maxRedirects: 0 });
      assert.equal(remote.status(), 404);
      assert.equal(remote.headers().location, undefined);
    }
    const remoteMe = await anonymous.request.get(url('/api/users/me'), { headers: {
      Host: '192.0.2.1', Cookie: 'rosharan_jwt=synthetic-role-browser; rosharan_dev_role=Leader',
    } });
    assert.equal(remoteMe.status(), 200);
    const remoteAuth = await remoteMe.json();
    assert.equal(remoteAuth.position, 'Commander'); assert.equal('devRole' in remoteAuth, false);
    await anonymous.close(); cases++;
    for (const width of [1440, 320]) {
      const ctx = await context({ viewport: { width, height: width === 320 ? 900 : 1000 }, isMobile: width === 320, hasTouch: width === 320 });
      const page = await ctx.newPage(); page.setDefaultTimeout(15000);
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(base.href);
      await capabilities(ctx, 'Leader', true); await protectedRoutes(ctx, true);
      const entry = width === 320 ? page.locator('.dev-role-notice') : page.getByRole('link', { name: 'Dev tools', exact: true });
      assert.equal(await page.locator('.archive-sidebar').isVisible(), width === 1440);
      assert.equal(await page.locator('.mobile-dock').isVisible(), width === 320);
      await entry.click(); await screen(page, 'Leader');
      assert.deepEqual(await page.getByLabel('Effective role for local testing').locator('option').evaluateAll(options => options.map(option => option.value)), ['Recruit','Squire','Knight','Bondsmith','Commander','Lord Commander','Leader','Co-leader','Member','actual']);
      for (const rank of ['Recruit','Squire','Knight','Bondsmith','Commander','Lord Commander']) {
        await choose(page, rank, rank); await capabilities(ctx, rank, false); await protectedRoutes(ctx, false);
      }
      await choose(page, 'Member', 'Member');
      await capabilities(ctx, 'Member', false); await protectedRoutes(ctx, false);
      const cookie = (await ctx.cookies()).find(cookie => cookie.name === 'rosharan_dev_role');
      assert.equal(cookie.value, 'Member'); assert.equal(cookie.path, base.pathname);
      assert.equal(cookie.httpOnly, true); assert.equal(cookie.sameSite, 'Strict');
      assert.ok(cookie.expires > Date.now() / 1000 + 29 * 86400);
      await page.reload(); await screen(page, 'Member');
      assert.equal(await page.getByLabel('Effective role for local testing').inputValue(), 'Member');
      await capabilities(ctx, 'Member', false);
      await page.goto(base.href); await page.locator('.dev-role-notice').click(); await screen(page, 'Member');
      await choose(page, 'actual', 'Commander');
      await capabilities(ctx, 'Commander', false); await protectedRoutes(ctx, false);
      await page.reload(); await screen(page, 'Commander');
      await choose(page, 'Leader', 'Leader');
      await capabilities(ctx, 'Leader', true); await protectedRoutes(ctx, true);
      await page.reload(); await screen(page, 'Leader');
      const geometry = await page.evaluate(() => ({ viewport: innerWidth, width: document.documentElement.scrollWidth }));
      assert.ok(geometry.width <= geometry.viewport, `No horizontal overflow at ${width}: ${JSON.stringify(geometry)}`);
      assert.ok(await page.getByRole('button', { name: 'Apply role', exact: true }).isVisible());
      const target = await page.getByRole('button', { name: 'Apply role', exact: true }).boundingBox();
      assert.ok(target.height >= 44, 'Native apply control keeps its 44px touch target');
      if (evidence) { await mkdir(evidence, { recursive: true }); await page.screenshot({ path: join(evidence, `${scope}-${width}-roles.png`), fullPage: true }); }
      await ctx.close(); cases++;
    }
    const nojs = await context({ javaScriptEnabled: false });
    const page = await nojs.newPage(); await page.goto(url('/dev/roles'));
    await choose(page, 'Member', 'Member'); await protectedRoutes(nojs, false);
    await choose(page, 'actual', 'Commander'); await choose(page, 'Leader', 'Leader');
    await nojs.close(); cases++;
  }
  assert.deepEqual(errors, []);
  console.log(`PASS role browser ${production ? 'production' : 'development'} ${scope}: ${cases} contexts`);
} finally { await browser.close(); }
