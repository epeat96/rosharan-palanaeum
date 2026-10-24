import { openWarDisclosure } from '../helpers/war-disclosures.mjs';
import { seedEffectsOff } from '../helpers/effects-consent.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { request } from 'node:http';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, type Page, type Request } from 'playwright';
import { databaseSessionToken } from '../helpers/session-fixture';
import pg from 'pg';
import { disposableDatabaseUrl, disposableRuntimeDatabaseUrl } from '../helpers/dependencies-database';

const encryptionKey=randomBytes(32).toString('base64');
const secret = 'ci-only-disposable-jwt-secret-000000000000';
const reportName = 'CI disposable chart fixture';
const source = { version: 1, from: 1, to: 100, warId: '42', warResult: 'victory' };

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
  const fixtureSessionIds:string[]=[];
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
    await pool.query('DELETE FROM torn_shared_reservations WHERE owner_id=100');
    await pool.query('DELETE FROM torn_shared_aliases WHERE owner_id=100');
    await pool.query("DELETE FROM torn_shared_cooldowns WHERE identity='owner:100'");
    await pool.query('DELETE FROM torn_shared_reservations WHERE owner_id=102');
    await pool.query('DELETE FROM torn_shared_aliases WHERE owner_id=102');
    await pool.query("DELETE FROM torn_shared_cooldowns WHERE identity='owner:102'");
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
    const {generateSnapshot}=await import('../../src/lib/report-snapshot');
    const fixtureAttacks=Array.from({length:8},(_,id)=>({id:id+1,started:id+1,attacker_id:id<6?100:101,
      attacker_name:id<6?'CI Member 1':'CI Member 2',attacker_faction_id:55523,defender_id:999,
      defender_name:'Opponent',defender_faction_id:999,defender_faction_name:'Disposable opponent',
      mod_war:2,chain:id+1,result:'Hospitalized',respect_gain:1,mod_fair_fight:2,mod_group:1,mod_retaliation:1,mod_overseas:1,mod_chain:1}));
    fixtureAttacks.push({...fixtureAttacks[0],id:99,attacker_id:999,attacker_faction_id:999,defender_id:100,defender_faction_id:55523});
    const snapshot=generateSnapshot(fixtureAttacks as any,[],{factionId:55523,from:1,to:100,warId:42,outcome:'victory',outcomeSource:'leadership-override',generatedAt:Date.now(),rosterAt:Date.now(),roster:[{id:100,name:'CI Member 1',role:'Knight'},{id:101,name:'CI Member 2',role:'Knight'}],coverage:{status:'unknown',attacks:8,revives:0}});
    const report={...snapshot,warControlsSource:source};
    await pool.query(`INSERT INTO reports (name, faction_id, created_at, data, war_result, snapshot_trust) VALUES ($1, $2, $3, $4, $5, 'server-generated') ON CONFLICT (name, faction_id) DO UPDATE SET data = excluded.data, snapshot_trust='server-generated'`,
      [reportName, 55523, Date.now(), JSON.stringify(report), 'victory']);
    const fixture=await databaseSessionToken(pool,{id:100,name:'CI Member 1',factionId:55523,position:'Knight'},encryptionKey,secret);
    fixtureSessionIds.push(fixture.id);
    const commander=await databaseSessionToken(pool,{id:102,name:'CI Commander',factionId:55523,position:'Commander'},encryptionKey,secret);
    fixtureSessionIds.push(commander.id);
    server = spawn(process.execPath, ['--import',new URL('../helpers/browser-upstream.mjs',import.meta.url).pathname,'dist/server/entry.mjs'], {
      env: { ...process.env, NODE_ENV: 'production', TORN_LIMIT_MODE: 'single-instance', TORN_CLIENT_IP_MODE: 'shared', HOST: '127.0.0.1', PORT: String(port), DATABASE_URL: runtimeUrl, JWT_SECRET: secret, SESSION_ENCRYPTION_KEY: encryptionKey, CI_SMOKE_UPSTREAM_KEY: fixture.key, CI_SMOKE_COMMANDER_KEY: commander.key,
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
    await seedEffectsOff(context, base);
    // Deny external browser traffic; all credentials and data are disposable fixtures.
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    page = await context.newPage();
    page.on('request', req => { pending.set(req, fixturePath(req.url())); });
    page.on('requestfinished', req => { pending.delete(req); recordResource(`finished ${fixturePath(req.url())}`); });
    page.on('requestfailed', req => { pending.delete(req); recordResource(`failed ${fixturePath(req.url())} ${req.failure()?.errorText}`); });
    page.on('response', res => { recordResource(`${res.status()} ${fixturePath(res.url())}`); });
    const memberLiveRequests:string[]=[];
    page.on('request',req=>{
      const path=new URL(req.url()).pathname;
      if(['/api/war/report','/api/war/raw-events','/api/war/get-war-times','/api/war/import-jobs'].some(endpoint=>path===`${base}${endpoint}`||path.startsWith(`${base}${endpoint}/`)))memberLiveRequests.push(path);
    });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const privatePage = await fetch(`${origin}${base}/`, { redirect: 'manual' });
    assert.equal(privatePage.status, 302);
    const loginTarget=new URL(privatePage.headers.get('Location')!,origin);
    assert.equal(loginTarget.pathname,`${base}/login`);
    if(loginTarget.search)assert.equal(loginTarget.searchParams.get('returnTo'),`${base}/`);
    assert.equal(privatePage.headers.get('Cache-Control'), 'private, no-store');
    assert.equal((await page.goto(`${origin}${base}/login`))?.status(), 200);
    await page.locator('#auth-api-key-input').waitFor({ state: 'visible' });
    assert.match(await page.title(), /Rosharan Palanaeum/);
    assert.equal(await page.locator('aside').count(), 0, 'Anonymous login does not render private navigation');
    assert.equal(await page.locator('main').count(),1,'Standalone login has a main landmark');
    assert.equal(await page.getByRole('button',{name:'View report',exact:true}).count(),0,'Anonymous login does not render private report controls');

    await context.addCookies([{ name: 'rosharan_jwt', value: fixture.token, url: origin, httpOnly: true, sameSite: 'Lax' }]);
    const me = await context.request.get(`${origin}${base}/api/users/me`);
    assert.equal(me.status(), 200, 'Persisted encrypted server session accepted');
    const memberAuth=await me.json();
    assert.equal(memberAuth.id, 100);
    assert.equal(memberAuth.position,'Knight','Smoke member uses the real low-rank contract');
    assert.equal(memberAuth.factionId,55523);
    assert.equal(memberAuth.can_manage_reports,false);
    assert.equal(memberAuth.can_manage_payouts,false);
    assert.equal(memberAuth.can_manage_permissions,false);
    assert.equal(me.headers()['cache-control'],'private, no-store');
    const memberWar=await page.goto(`${origin}${base}/war`);
    assert.equal(memberWar?.status(), 200);
    assert.equal(memberWar?.headers()['cache-control'],'private, no-store');
    const links = await page.locator('aside a').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
    assert.ok(links.includes(`${base}/war`), 'Sidebar uses the canonical configured base');
    assert.ok(links.every(link => !link || !link.startsWith('//') && !link.includes('/palanaeum//')), 'No doubled base slashes');
    const retired = await context.request.post(`${origin}${base}/api/war/init-db`, { headers: { Origin: origin, 'Content-Type': 'application/json' }, data: {} });
    assert.equal(retired.status(), 410, 'HTTP migrations are retired');
    assert.equal(retired.headers()['cache-control'], 'private, no-store');
    await page.getByRole('button', { name: `Open ${reportName}`, exact: true }).click();
    await page.getByRole('button',{name:'Show charts',exact:true}).click();
    await page.locator('.recharts-surface').first().waitFor({ state: 'visible' });
    assert.ok(await page.locator('.recharts-surface').count() >= 2, 'Score and loss charts render');
    assert.ok(await page.locator('.recharts-bar-rectangle').count() > 0, 'Charts render actual bars');
    assert.equal(await page.locator('#auth-gate-overlay').count(), 0, 'Signed session dismisses gate');
    assert.equal(await page.getByLabel('War ID').count(),0,'Members have no live war controls');
    for(const name of ['View report','Attack and revive details','Update report'])assert.equal(await page.getByRole('button',{name,exact:true}).count(),0,`Members cannot ${name}`);
    assert.deepEqual(memberLiveRequests,[],'Member saved history and charts never request live sources');
    for(const endpoint of ['/api/war/report?from=1&to=100','/api/war/raw-events?kind=attacks&from=1&to=100','/api/war/get-war-times?warId=42','/api/war/import-jobs']){
      const denied=await context.request.get(`${origin}${base}${endpoint}`);
      assert.equal(denied.status(),403,`Member cannot access ${endpoint}`);
      assert.equal(denied.headers()['cache-control'],'private, no-store');
    }
    const accoladesHref=await page.getByRole('link',{name:'Accolades',exact:true}).getAttribute('href');
    assert.ok(accoladesHref);const accoladesUrl=new URL(accoladesHref,origin);
    assert.equal(accoladesUrl.pathname,`${base}/war/accolades`);
    assert.match(accoladesUrl.searchParams.get('reportId')??'',/^[a-f0-9-]{36}$/);
    assert.equal(accoladesUrl.searchParams.get('revision'),'1');
    assert.equal((await page.goto(accoladesUrl.toString()))?.status(),200);
    await page.locator('svg[data-icon]').first().waitFor({ state: 'visible' });
    assert.ok(await page.locator('svg[data-icon]').count() > 0, 'astro-icon resolves bundled game icons');

    // A separate real DB session proves command rank without elevating the Member fixture.
    const commanderContext=await browser.newContext({viewport:{width:1440,height:1000}});
    await seedEffectsOff(commanderContext,base);
    await commanderContext.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await commanderContext.addCookies([{name:'rosharan_jwt',value:commander.token,url:origin,httpOnly:true,sameSite:'Lax'}]);
    const commanderMe=await commanderContext.request.get(`${origin}${base}/api/users/me`);
    assert.equal(commanderMe.status(),200);
    const commanderAuth=await commanderMe.json();
    assert.equal(commanderAuth.id,102);
    assert.equal(commanderAuth.position,'Commander');
    assert.equal(commanderAuth.factionId,55523);
    assert.equal(commanderAuth.can_manage_reports,true);
    assert.equal(commanderAuth.can_manage_payouts,true);
    assert.equal(commanderAuth.can_manage_permissions,false,'Command rank does not grant permission delegation');
    assert.equal(commanderMe.headers()['cache-control'],'private, no-store');
    const commanderPage=await commanderContext.newPage();
    commanderPage.on('pageerror',error=>errors.push(error.message));
    assert.equal((await commanderPage.goto(`${origin}${base}/war`))?.status(),200);
    await openWarDisclosure(commanderPage,'war-report-history');
    await commanderPage.getByRole('button',{name:`Open ${reportName}`,exact:true}).click();
    await commanderPage.getByRole('heading',{name:`Report: ${reportName}`,exact:true}).waitFor({state:'visible'});
    const warId=commanderPage.getByLabel('War ID');
    assert.equal(await warId.inputValue(),'42','Commander restores saved source controls');
    await warId.fill('99');
    const commanderAccoladesHref=await commanderPage.getByRole('link',{name:'Accolades',exact:true}).getAttribute('href');
    assert.equal(commanderAccoladesHref,accoladesHref,'Editing live controls preserves the saved accolade revision');
    await warId.fill('42');
    const liveResponse=commanderPage.waitForResponse(res=>new URL(res.url()).pathname===`${base}/api/war/report`);
    await commanderPage.getByRole('button',{name:'View report',exact:true}).click();
    const live=await liveResponse;
    assert.equal(live.status(),200,'Commander can generate a live report through production authorization');
    assert.equal(live.headers()['cache-control'],'private, no-store');
    const liveReport=await live.json();
    assert.equal(liveReport.meta.ourFactionId,55523);
    assert.equal(liveReport.provenance.trust,'server-generated');
    assert.equal(liveReport.provenance.warId,42);
    assert.equal(liveReport.provenance.from,1);
    assert.equal(liveReport.provenance.to,100);
    assert.equal(liveReport.warResult,'victory');
    assert.ok(liveReport.snapshotToken,'Live report includes a signed snapshot');
    await commanderPage.getByRole('heading',{name:'Current report',exact:true}).waitFor({state:'visible'});
    await openWarDisclosure(commanderPage,'war-report-advanced');
    assert.equal(await commanderPage.getByRole('button',{name:'Attack and revive details',exact:true}).count(),1,'Commander retains raw data controls');
    await commanderContext.close();
    // Actual proxy session/owner limits; include the fresh authority proofs spent
    // above instead of resetting quota or assuming only one cold proof occurred.
    const priorOwnerReads=(await pool.query('SELECT count(*)::int AS count FROM torn_shared_reservations WHERE owner_id=100 AND requested_at>$1',[Date.now()-60_000])).rows[0].count;
    assert.ok(priorOwnerReads>0&&priorOwnerReads<60,'Role proofs consume the same bounded owner budget');
    let proxyLimited:import('playwright').APIResponse|undefined;
    let successful=0;
    for(let i=0;i<61;i++){
      const response=await context.request.get(`${origin}${base}/api/torn/faction/55523/members`,{headers:{'X-Torn-ApiKey':'invalid-key!'}});
      if(response.status()===429){proxyLimited=response;break;}
      assert.equal(response.status(),200);successful++;
    }
    assert.equal(priorOwnerReads+successful,60,'Authority proofs plus proxy reads exhaust exactly the 60-request owner bound');
    assert.ok(proxyLimited,'proxy/owner budget must reject within 61 attempts');
    assert.ok(Number(proxyLimited.headers()['retry-after'])>=1);
    const proxyError=await proxyLimited.json();assert.equal(proxyError.requestId,proxyLimited.headers()['x-request-id']);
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
    for(const id of fixtureSessionIds)await pool.query('DELETE FROM sessions WHERE id=$1',[id]);
    await pool.query('DELETE FROM torn_shared_reservations WHERE owner_id=100');
    await pool.query('DELETE FROM torn_shared_aliases WHERE owner_id=100');
    await pool.query("DELETE FROM torn_shared_cooldowns WHERE identity='owner:100'");
    await pool.query('DELETE FROM torn_shared_reservations WHERE owner_id=102');
    await pool.query('DELETE FROM torn_shared_aliases WHERE owner_id=102');
    await pool.query("DELETE FROM torn_shared_cooldowns WHERE identity='owner:102'");
    await pool.end();
  }
});
