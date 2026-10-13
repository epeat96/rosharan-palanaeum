import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, type Page, type Request } from 'playwright';
import { SignJWT } from 'jose';
import pg from 'pg';
import { disposableDatabaseUrl, disposableRuntimeDatabaseUrl } from '../helpers/dependencies-database';

const secret = 'ci-only-disposable-jwt-secret-000000000000';
const reportName = 'CI disposable chart fixture';
const source = { version: 1, from: 1, to: 100, warId: '42', warResult: 'victory' };
const report = {
  warControlsSource: source,
  meta: { ourFactionId: 55523, opposingFactionName: 'Disposable opponent', factionMeanValidScore: 4,
    totalDefensiveHosps: 0, totalDefensiveRevives: 0, totalOffensiveRevives: 0 },
  attacks: { total: 8, totalValid: 8, totalInvalid: 0, inside: 8, validOutside: 0, invalidOutside: 0, uniqueAttackers: 2,
    raw: [], members: [6, 2].map((score, index) => ({ attackerId: index + 100, member: `CI Member ${index + 1}`,
      rank: 'Knight', total: score, totalValid: score, totalInvalid: 0, inside: score, validOutside: 0,
      invalidOutside: 0, defensiveHosps: 0, defensiveRevives: 0, offensiveRevives: 0, validScore: score,
      shareTier: '1.0x', deviationPct: index ? -50 : 50, effectiveShares: 1, losses: index + 1 })) },
  revives: { total: 0, successful: 0, failed: 0, uniqueRevivers: 0, members: [], raw: [] },
};

function rawRequest(port: number, path: string, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, path, headers: { Host: host }, timeout: 5000 }, res => {
      res.resume(); res.on('end', () => resolve(res.statusCode!));
    });
    req.on('error', reject); req.on('timeout', () => req.destroy(new Error('Request timed out'))); req.end();
  });
}

test('production browser smoke: auth, base routes, icons, charts and malformed Host survive', {
  skip: process.env.CI_BROWSER_SMOKE !== '1', timeout: 90_000,
}, async (t) => {
  const databaseUrl = disposableDatabaseUrl(process.env.CI_TEST_DATABASE_URL);
  const runtimeUrl = disposableRuntimeDatabaseUrl(databaseUrl);
  const base = (process.env.BASE_PATH || '/').replace(/\/$/, '');
  assert.ok(base === '' || /^\/[\w-]+$/.test(base), 'Smoke supports root or a single safe base segment');
  const port = Number(process.env.CI_SMOKE_PORT || '4514');
  assert.ok(Number.isInteger(port) && port > 1024 && port < 65536);
  const origin = `http://127.0.0.1:${port}`;
  const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 5000 });
  let server: ReturnType<typeof spawn> | undefined;
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  let logs = '';
  let roleCreated = false;
  let page: Page | undefined;
  const pending = new Map<Request, string>();
  const resources: string[] = [];
  // Never include headers, bodies, cookies, URL credentials, query strings or fragments.
  const fixturePath = (url: string) => {
    const parsed = new URL(url);
    return parsed.origin === origin ? parsed.pathname : `${parsed.origin}/[external]`;
  };
  const recordResource = (value: string) => {
    resources.push(value);
    if (resources.length > 60) resources.shift();
  };
  try {
    // The guarded database is disposable; the app gets DML-only privileges and a fixed long dummy password.
    await pool.query("CREATE ROLE rosharan_ci_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD 'ci-runtime-only-disposable-2026'");
    roleCreated = true;
    await pool.query('GRANT CONNECT ON DATABASE rosharan_ci TO rosharan_ci_runtime');
    await pool.query('GRANT USAGE ON SCHEMA public TO rosharan_ci_runtime');
    await pool.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO rosharan_ci_runtime');
    await pool.query('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO rosharan_ci_runtime');
    const runtimePool = new pg.Pool({ connectionString: runtimeUrl, connectionTimeoutMillis: 5000 });
    try {
      await assert.rejects(runtimePool.query('CREATE TABLE must_not_create (id int)'), (error: any) => error.code === '42501');
    } finally { await runtimePool.end(); }
    await pool.query('INSERT INTO reports (name, faction_id, created_at, data, war_result) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (name, faction_id) DO UPDATE SET data = excluded.data',
      [reportName, 55523, Date.now(), JSON.stringify(report), 'victory']);
    server = spawn(process.execPath, ['dist/server/entry.mjs'], {
      env: { ...process.env, NODE_ENV: 'production', TORN_LIMIT_MODE: 'single-instance', TORN_CLIENT_IP_MODE: 'shared', HOST: '127.0.0.1', PORT: String(port), DATABASE_URL: runtimeUrl, JWT_SECRET: secret,
        SERVER_CERT_PATH: '', SERVER_KEY_PATH: '' }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.stdout!.on('data', chunk => { logs = (logs + chunk).slice(-20_000); });
    server.stderr!.on('data', chunk => { logs = (logs + chunk).slice(-20_000); });
    server.on('error', error => { logs += String(error); });
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (server.exitCode !== null) break;
      try {
        const response = await fetch(`${origin}${base}/api/users/me`, { signal: AbortSignal.timeout(1000) });
        if (response.status === 401) { ready = true; break; }
      } catch {}
      await delay(100);
    }
    assert.ok(ready, `Standalone server did not become ready: ${logs}`);
    // Patched Astro validates Host and falls back to the server-controlled origin.
    assert.equal(await rawRequest(port, `${base}/api/users/me`, 'localhost:invalid'), 401);
    assert.equal((await fetch(`${origin}${base}/api/users/me`)).status, 401, 'Server survives malformed Host');
    if (base) assert.equal((await fetch(`${origin}${base}X/api/users/me`, { redirect: 'manual' })).status, 404, 'Base-prefix lookalikes cannot route');
    const login = await fetch(`${origin}${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: '{}' });
    assert.equal(login.status, 400, 'Missing credentials rejected without contacting Torn');

    browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    // Deny external browser traffic; all credentials and data are disposable fixtures.
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    page = await context.newPage();
    page.on('request', req => { pending.set(req, fixturePath(req.url())); });
    page.on('requestfinished', req => { pending.delete(req); recordResource(`finished ${fixturePath(req.url())}`); });
    page.on('requestfailed', req => { pending.delete(req); recordResource(`failed ${fixturePath(req.url())} ${req.failure()?.errorText}`); });
    page.on('response', res => { recordResource(`${res.status()} ${fixturePath(res.url())}`); });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const privatePage = await fetch(`${origin}${base}/`, { redirect: 'manual' });
    assert.equal(privatePage.status, 302);
    assert.equal(privatePage.headers.get('Location'), `${base}/login`);
    assert.equal(privatePage.headers.get('Cache-Control'), 'private, no-store');
    assert.equal((await page.goto(`${origin}${base}/login`))?.status(), 200);
    await page.locator('#auth-gate-overlay').waitFor({ state: 'visible' });
    assert.match(await page.title(), /Rosharan Palanaeum/);
    assert.equal(await page.locator('aside').count(), 0, 'Anonymous login does not render private navigation');
    assert.equal(await page.locator('main').count(), 0, 'Anonymous login does not render private content');

    const token = await new SignJWT({ id: 100, name: 'CI Member 1', factionId: 55523, factionName: 'Rosharan Alliance', position: 'Knight' })
      .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('5m').sign(new TextEncoder().encode(secret));
    await context.addCookies([{ name: 'rosharan_jwt', value: token, url: origin, httpOnly: true, sameSite: 'Lax' }]);
    await context.addInitScript(() => {
      localStorage.setItem('rosharan_auth_verified', 'true');
      localStorage.setItem('rosharan_player_name', 'CI Member 1');
      localStorage.setItem('rosharan_faction_id', '55523');
      localStorage.setItem('rosharan_faction_position', 'Knight');
    });
    const me = await context.request.get(`${origin}${base}/api/users/me`);
    assert.equal(me.status(), 200, 'Dummy signed session accepted');
    assert.equal((await me.json()).id, 100);
    assert.equal((await page.goto(`${origin}${base}/war`))?.status(), 200);
    const links = await page.locator('aside a').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
    assert.ok(links.includes(`${base}/war`), 'Sidebar uses the canonical configured base');
    assert.ok(links.every(link => !link || !link.startsWith('//') && !link.includes('/palanaeum//')), 'No doubled base slashes');
    const retired = await context.request.post(`${origin}${base}/api/war/init-db`, { headers: { Origin: origin, 'Content-Type': 'application/json' }, data: {} });
    assert.equal(retired.status(), 410, 'HTTP migrations are retired');
    assert.equal(retired.headers()['cache-control'], 'private, no-store');
    await page.getByRole('button', { name: reportName, exact: true }).click();
    await page.locator('.recharts-surface').first().waitFor({ state: 'visible' });
    assert.ok(await page.locator('.recharts-surface').count() >= 2, 'Score and loss charts render');
    assert.ok(await page.locator('.recharts-bar-rectangle').count() > 0, 'Charts render actual bars');
    assert.equal(await page.locator('#auth-gate-overlay').count(), 0, 'Signed session dismisses gate');
    assert.equal(await page.getByLabel('War ID (optional override)').inputValue(), '42');
    await page.getByLabel('War ID (optional override)').fill('99');
    assert.equal(await page.getByRole('link', { name: 'Accolades' }).getAttribute('href'), `${base}/war/accolades?reportName=${encodeURIComponent(reportName)}`, 'Saved snapshot navigation survives unrelated form changes');
    assert.equal((await page.goto(`${origin}${base}/war/accolades?reportName=${encodeURIComponent(reportName)}`))?.status(), 200);
    await page.locator('svg[data-icon]').first().waitFor({ state: 'visible' });
    assert.ok(await page.locator('svg[data-icon]').count() > 0, 'astro-icon resolves bundled game icons');
    // Exercise real login/proxy middleware throttles without any valid Torn credential or upstream traffic.
    for (let i = 0; i < 60; i++) {
      const rejected = await context.request.get(`${origin}${base}/api/torn/faction/55523/members`, { headers: { 'X-Torn-ApiKey': 'invalid-key!' } });
      assert.equal(rejected.status(), 401);
    }
    const proxyLimited = await context.request.get(`${origin}${base}/api/torn/faction/55523/members`, { headers: { 'X-Torn-ApiKey': 'invalid-key!' } });
    assert.equal(proxyLimited.status(), 429); assert.ok(Number(proxyLimited.headers()['retry-after']) >= 1);
    const proxyError = await proxyLimited.json(); assert.equal(proxyError.requestId, proxyLimited.headers()['x-request-id']);
    // One login reservation was spent above; another 299 complete the aggregate300 fixture window.
    for (let i = 0; i < 299; i++) {
      const rejected = await context.request.post(`${origin}${base}/api/auth/login`, { headers: { Origin: origin }, data: {} });
      assert.equal(rejected.status(), 400);
    }
    const loginLimited = await context.request.post(`${origin}${base}/api/auth/login`, { headers: { Origin: origin }, data: {} });
    assert.equal(loginLimited.status(), 429); assert.ok(Number(loginLimited.headers()['retry-after']) >= 1);
    assert.equal(loginLimited.headers()['cache-control'], 'private, no-store');
    const loginError = await loginLimited.json(); assert.equal(loginError.requestId, loginLimited.headers()['x-request-id']);
    assert.deepEqual(errors, [], `Browser errors: ${errors.join('; ')}`);
    await context.close();
  } catch (error) {
    const state = await Promise.race([
      page?.evaluate(() => ({
        readyState: document.readyState,
        gate: !!document.querySelector('#auth-gate-overlay'),
        input: !!document.querySelector('#auth-api-key-input'),
        islands: Array.from(document.querySelectorAll('astro-island')).slice(0, 20)
          .map(node => ({ ssr: node.hasAttribute('ssr') })),
      })).catch(() => null),
      delay(1000).then(() => 'Browser state unavailable within 1s'),
    ]);
    t.diagnostic(JSON.stringify({ state, pending: [...pending.values()].slice(-60), resources, serverLogs: logs.slice(-4000) }));
    throw error;
  } finally {
    await browser?.close();
    if (server && server.exitCode === null && server.pid) {
      const exited = once(server, 'exit');
      server.kill('SIGTERM');
      const stopped = await Promise.race([exited.then(() => true), delay(5000).then(() => false)]);
      if (!stopped) { server.kill('SIGKILL'); await exited; }
    }
    await pool.query('DELETE FROM reports WHERE name = $1 AND faction_id = $2', [reportName, 55523]).catch(() => {});
    if (roleCreated) {
      await pool.query('DROP OWNED BY rosharan_ci_runtime');
      await pool.query('DROP ROLE rosharan_ci_runtime');
    }
    await pool.end();
  }
});
