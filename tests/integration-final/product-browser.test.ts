import { seedEffectsOff, dismissEffectsConsent } from '../helpers/effects-consent.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { chromium, type Page } from 'playwright';
import { disposableDatabaseUrl, disposableRuntimeDatabaseUrl } from '../helpers/dependencies-database';
const enabled = process.env.INTEGRATION_BROWSER === '1';
test('combined production app: encrypted DB login, strict CSP, root/subpath layouts, guides, dashboard, cross-tab and reauth', { skip: !enabled, timeout: 180000 }, async () => {
    const adminUrl = disposableDatabaseUrl(process.env.CI_TEST_DATABASE_URL);
    assert.equal(new URL(adminUrl).port, '5459');
    const runtimeUrl = disposableRuntimeDatabaseUrl(adminUrl);
    const base = (process.env.BASE_PATH ?? '/').replace(/\/$/, '');
    assert.ok(['', '/palanaeum'].includes(base));
    const origin = 'http://127.0.0.1:4620';
    const pool = new pg.Pool({ connectionString: adminUrl });
    const temporary = await mkdtemp('/tmp/audit2-browser-');
    const statePath = `${temporary}/state.json`;
    const identities = [{ id: 710001, name: 'Integration Archivist', factionId: 55523, position: 'Leader', key: randomBytes(16).toString('hex') },
        { id: 710002, name: 'Integration Vanguard', factionId: 53765, position: 'Leader', key: randomBytes(16).toString('hex') }];
    await writeFile(statePath, JSON.stringify({ identities }));
    const secret = randomBytes(40).toString('hex'), encryption = randomBytes(32).toString('base64');
    const server = spawn(process.execPath, ['--import', new URL('./upstream.mjs', import.meta.url).pathname, 'scripts/deployment-start.mjs'], { env: { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: '4620', DATABASE_URL: runtimeUrl, JWT_SECRET: secret, SESSION_ENCRYPTION_KEY: encryption, SESSION_ENCRYPTION_PREVIOUS_KEYS: '', TORN_LIMIT_MODE: 'single-instance', TORN_CLIENT_IP_MODE: 'shared', CSP_MODE: 'enforce', INTEGRATION_UPSTREAM_STATE: statePath, SERVER_CERT_PATH: '', SERVER_KEY_PATH: '', SECURITY_ALERT_WEBHOOK_URL: '', SECURITY_AUDIT_DIR: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let serverLogs = '';
    for (const stream of [server.stdout, server.stderr])
        stream?.on('data', data => { serverLogs = (serverLogs + data).slice(-10000); });
    const browser = await chromium.launch();
    let currentPage: Page | undefined;
    const evidence = process.env.INTEGRATION_EVIDENCE_DIR || 'docs/superpowers/progress/integration-evidence';
    await mkdir(evidence, { recursive: true });
    const errors: string[] = [];
    const metrics: any[] = [];
    let reportId: string | undefined;
    let versionId: string | undefined;
    const workers: ReturnType<typeof spawn>[] = [];
    const layout = async (page: Page, label: string) => {
        await page.locator('main').waitFor();
        const metric = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, main: document.querySelectorAll('main').length, h1: document.querySelectorAll('h1').length }));
        metrics.push({ label, ...metric });
        assert.ok(metric.scroll <= metric.width + 1, `${label}: horizontal overflow ${metric.scroll}/${metric.width}`);
        assert.equal(metric.main, 1, `${label}: one main landmark`);
        assert.equal(metric.h1, 1, `${label}: one page h1`);
        await page.screenshot({ path: `${evidence}/${base ? 'subpath' : 'root'}-${label}.png`, fullPage: true });
    };
    try {
        let ready = false;
        for (let i = 0; i < 80; i++) {
            if (server.exitCode !== null)
                throw new Error('Production server failed to start: ' + serverLogs);
            try {
                if ((await fetch(`${origin}${base}/api/health`)).ok) {
                    ready = true;
                    break;
                }
            }
            catch { }
            await delay(100);
        }
        assert.ok(ready, 'standalone readiness');
        const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
        await seedEffectsOff(context, base);
        await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
        await context.addInitScript(() => { (window as any).__csp = []; document.addEventListener('securitypolicyviolation', event => { (window as any).__csp.push({ directive: event.effectiveDirective, disposition: event.disposition }); }); });
        const page = await context.newPage();
        currentPage = page;
        page.on('pageerror', error => errors.push(error.message));
        page.on('dialog', dialog => void dialog.accept());
        const login = async (target: string, key = identities[0].key) => { await page.goto(`${origin}${base}/login?reauth=1&returnTo=${encodeURIComponent(base + target)}`); await page.getByLabel('Torn API key', { exact: true }).fill(key); await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await page.waitForURL(`${origin}${base}${target}`); };
        const denied = async (client: any, path: string, status: number, extraHeaders: Record<string, string> = {}) => {
            const response = await client.post(`${origin}${base}${path}`, { headers: { ...extraHeaders, 'Content-Type': 'application/json' }, data: 'private-malformed-body' });
            assert.equal(response.status(), status);
            const id = response.headers()['x-request-id'];
            assert.match(id, /^[a-f\d-]{36}$/);
            let events: any[] = [];
            for (let i = 0; i < 20; i++) {
                events = serverLogs.split('\n').flatMap(line => { try {
                    return [JSON.parse(line)];
                }
                catch {
                    return [];
                } }).filter(event => event.requestId === id);
                if (events.some(event => event.event === 'permission' || event.event === 'purge'))
                    break;
                await delay(10);
            }
            assert.ok(events.some(event => event.event === 'auth' && event.action === 'access' && event.outcome === (status === 500 ? 'failure' : 'denied')));
            assert.ok(events.some(event => event.event === (path === '/api/admin/users' ? 'permission' : 'purge')));
            assert.doesNotMatch(JSON.stringify(events), /private-malformed|\/api\/|credential|rosharan_jwt/);
            return events;
        };
        for (const path of ['/api/admin/users', '/api/war/clear']) {
            await denied(page.request, path, 401);
            await denied(page.request, path, 401, { Cookie: 'rosharan_jwt=invalid-test-cookie' });
        }
        await page.goto(`${origin}${base}/guides/new`);
        assert.equal(new URL(page.url()).pathname, `${base}/login`);
        await page.setViewportSize({ width: 320, height: 780 });
        await layout(page, 'login-320');
        const loginResponse = await page.request.get(`${origin}${base}/login`);
        assert.doesNotMatch(loginResponse.headers()['content-security-policy'] ?? '', /script-src[^;]*unsafe-inline/);
        await login('/guides/new');
        await page.getByLabel('Title', { exact: true }).waitFor();
        const cookie = (await context.cookies()).find(cookie => cookie.name === 'rosharan_jwt');
        assert.ok(cookie?.httpOnly);
        assert.ok(cookie?.secure);
        const payload = JSON.parse(Buffer.from(cookie!.value.split('.')[1], 'base64url').toString());
        assert.equal(payload.apiKey, undefined);
        assert.equal(payload.key, undefined);
        const row = (await pool.query('SELECT credential FROM sessions WHERE id=$1', [payload.sid])).rows[0];
        assert.ok(row?.credential);
        assert.ok(!row.credential.includes(identities[0].key));
        const persisted = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }));
        assert.ok(!persisted.includes(identities[0].key));
        await page.getByLabel('Title', { exact: true }).fill('Integration disposable guide');
        await page.getByLabel('Guide address', { exact: true }).fill('integration-disposable-guide');
        await page.getByLabel('Description', { exact: true }).fill('Synthetic integrated preview and persistence');
        await page.getByLabel('Content (Markdown)').fill('## Safe integrated heading\n\n**Saved content**\n<script>window.integrationPwned=1</script><img src="x" onerror="window.integrationPwned=1">');
        await page.getByRole('button', { name: 'Preview', exact: true }).click();
        await page.getByRole('region', { name: 'Guide preview' }).getByRole('heading', { name: 'Safe integrated heading' }).waitFor();
        assert.equal(await page.evaluate(() => (window as any).integrationPwned), undefined);
        assert.equal(await page.getByRole('region', { name: 'Guide preview' }).locator('script,[onerror]').count(), 0);
        await layout(page, 'editor-320');
        // Real persistence, then a stale concurrent edit must fail without replacing either editor's text.
        await page.getByRole('button', { name: 'Publish Guide', exact: true }).click();
        await page.waitForURL(`${origin}${base}/guides/integration-disposable-guide`);
        const saved = (await pool.query("SELECT id, revision FROM guides WHERE slug='integration-disposable-guide'")).rows[0];
        assert.equal(saved.revision, 1);
        const runWorker = async () => {
            const worker = spawn(process.execPath, ['--import', new URL('./upstream.mjs', import.meta.url).pathname, 'dist/import-worker/runner.mjs', '--once'], { env: { ...process.env, NODE_ENV: 'production', DATABASE_URL: runtimeUrl, JWT_SECRET: secret, SESSION_ENCRYPTION_KEY: encryption, SESSION_ENCRYPTION_PREVIOUS_KEYS: '', TORN_LIMIT_MODE: 'single-instance', TORN_CLIENT_IP_MODE: 'shared', INTEGRATION_UPSTREAM_STATE: statePath, IMPORT_WORKER_HEALTH_FILE: `${temporary}/worker.json`, SECURITY_ALERT_WEBHOOK_URL: '', SECURITY_AUDIT_DIR: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
            workers.push(worker);
            const result = await Promise.race([once(worker, 'exit').then(([code]) => code), delay(20000).then(() => { throw new Error('Production worker deadline'); })]);
            assert.equal(result, 0, 'actual bundled worker exits cleanly');
        };
        const startJob = async (client: any) => { const response = await client.post(`${origin}${base}/api/war/import-jobs`, { data: { from: 1000, to: 1100 } }); assert.equal(response.status(), 202); return (await response.json()).job; };
        const queued = await startJob(page.request);
        assert.equal(queued.status, 'queued');
        assert.equal((await startJob(page.request)).id, queued.id);
        await page.goto(`${origin}${base}/war`);
        await page.getByText(`Import ${queued.id}: queued`, { exact: true }).waitFor();
        await page.reload();
        await page.getByText(`Import ${queued.id}: queued`, { exact: true }).waitFor();
        await runWorker();
        const completed = await page.request.get(`${origin}${base}/api/war/import-jobs/${queued.id}`);
        assert.equal(completed.status(), 200);
        const imported = (await completed.json()).job;
        assert.equal(imported.status, 'completed');
        assert.equal(imported.stages.attacks.inserted, 2);
        assert.equal(imported.stages.revives.inserted, 1);
        const other = await browser.newContext();
        const otherLogin = await other.request.post(`${origin}${base}/api/auth/login`, { data: { apiKey: identities[1].key } });
        assert.equal(otherLogin.status(), 200);
        assert.equal((await other.request.get(`${origin}${base}/api/war/import-jobs/${queued.id}`)).status(), 404, 'job reads bind exact faction/session owner');
        const otherQueued = await startJob(other.request);
        await runWorker();
        assert.equal((await (await other.request.get(`${origin}${base}/api/war/import-jobs/${otherQueued.id}`)).json()).job.status, 'completed');
        assert.equal((await pool.query("SELECT count(*)::int n FROM import_ownership WHERE event_id IN (720100,720101,720200)")).rows[0].n, 6);
        await pool.query("INSERT INTO import_legacy_retention(kind,event_id) VALUES('attacks',720101)");
        const clear = async (client: any) => { const preview = await client.post(`${origin}${base}/api/war/clear`, { data: { action: 'preview', from: 1000, to: 1100 } }); assert.equal(preview.status(), 200); const detail = await preview.json(); assert.deepEqual(detail.counts, { attacks: 2, revives: 1 }); const result = await client.post(`${origin}${base}/api/war/clear`, { data: { action: 'clear', from: 1000, to: 1100, confirmation: detail.confirmation } }); assert.equal(result.status(), 200); return result.json(); };
        const removedA = await clear(page.request);
        assert.deepEqual(removedA.deleted, { attacks: 0, revives: 0 });
        assert.equal((await pool.query('SELECT count(*)::int n FROM attacks WHERE id IN(720100,720101)')).rows[0].n, 2);
        const removedB = await clear(other.request);
        assert.deepEqual(removedB.deleted, { attacks: 1, revives: 1 });
        assert.equal((await pool.query('SELECT id FROM attacks WHERE id IN(720100,720101)')).rows[0].id, '720101');
        await other.close();
        await page.goto(`${origin}${base}/guides/integration-disposable-guide`);
        const guideFields = { guideId: saved.id, slug: 'integration-disposable-guide', originalSlug: 'integration-disposable-guide', expectedRevision: 1, title: 'Integration edited guide', description: 'Synthetic integrated preview and persistence', content: 'Published safe content', tags: [], featured: false };
        const changed = await page.request.patch(`${origin}${base}/api/guides`, { data: guideFields });
        assert.equal(changed.status(), 200);
        const stale = await page.request.patch(`${origin}${base}/api/guides`, { data: { ...guideFields, title: 'Must not overwrite' } });
        assert.equal(stale.status(), 409);
        assert.equal((await pool.query("SELECT title FROM guides WHERE slug='integration-disposable-guide'")).rows[0].title, 'Integration edited guide');
        await page.goto(`${origin}${base}/`);
        await page.getByRole('link', { name: 'Add New Guide', exact: true }).waitFor();
        await page.getByRole('link', { name: 'Edit Integration edited guide', exact: true }).waitFor({ state: 'visible' });
        await layout(page, 'library-320');
        for (const path of ['/roster', '/admin']) {
            await page.goto(`${origin}${base}${path}`);
            await layout(page, `${path.slice(1)}-320`);
        }
        const blocked = await browser.newContext({ viewport: { width: 320, height: 780 } });
        await blocked.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
        await blocked.addCookies(await context.cookies());
        await blocked.addInitScript(() => {
            for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { get() { throw new DOMException('Fixture storage blocked', 'SecurityError'); } });
        });
        const blockedPage = await blocked.newPage();
        blockedPage.on('pageerror', error => errors.push(error.message));
        await blockedPage.goto(`${origin}${base}/`);
        await dismissEffectsConsent(blockedPage);
        await blockedPage.getByRole('link', { name: 'Add New Guide', exact: true }).waitFor();
        await blockedPage.getByRole('link', { name: 'Edit Integration edited guide', exact: true }).waitFor({ state: 'visible' });
        await layout(blockedPage, 'library-blocked-storage-320');
        await blocked.close();
        for (let i = 0; i < 8; i++)
            await pool.query(`INSERT INTO attacks(id,started,attacker_id,attacker_name,attacker_faction_id,defender_id,defender_name,defender_faction_id,defender_faction_name,mod_war,chain,result,respect_gain,mod_fair_fight,mod_group,mod_retaliation,mod_overseas,mod_chain)
      VALUES($1,$2,710001,'Integration Archivist',55523,999,'Synthetic opponent',999,'Synthetic opponent',2,$3,'Hospitalized',1,2,1,1,1,1)`, [710100 + i, i + 1, i + 1]);
        const live = await page.request.get(`${origin}${base}/api/war/report?from=1&to=100&warResult=victory`);
        assert.equal(live.status(), 200);
        const snapshot = await live.json();
        assert.equal(snapshot.attacks.raw.length, 0);
        assert.equal(snapshot.provenance.factionId, 55523);
        const create = { name: 'Integration disposable report', operation: 'create', snapshotToken: snapshot.snapshotToken };
        const save = await page.request.post(`${origin}${base}/api/war/reports`, { data: create });
        assert.equal(save.status(), 200);
        const savedReport = await save.json();
        reportId = savedReport.id;
        const conflict = await page.request.post(`${origin}${base}/api/war/reports`, { data: create });
        assert.equal(conflict.status(), 409);
        assert.equal((await conflict.json()).existing.id, reportId);
        const replace = await page.request.post(`${origin}${base}/api/war/reports`, { data: { ...create, operation: 'replace', id: reportId, expectedRevision: 1 } });
        assert.equal(replace.status(), 200);
        assert.equal((await replace.json()).revision, 2);
        assert.equal((await page.request.post(`${origin}${base}/api/war/reports`, { data: { ...create, operation: 'replace', id: reportId, expectedRevision: 1 } })).status(), 409);
        const loaded = await page.request.get(`${origin}${base}/api/war/reports/id/${reportId}?revision=1`);
        assert.equal(loaded.status(), 200);
        assert.deepEqual((await loaded.json()).attacks, snapshot.attacks);
        const archived = await page.request.patch(`${origin}${base}/api/war/reports/id/${reportId}`, { data: { operation: 'archive', expectedRevision: 2 } });
        assert.equal(archived.status(), 200);
        const archivedData = await archived.json();
        const restored = await page.request.patch(`${origin}${base}/api/war/reports/id/${reportId}`, { data: { operation: 'restore', expectedRevision: archivedData.revision } });
        assert.equal(restored.status(), 200);
        const restoredData = await restored.json();
        const version = await page.request.post(`${origin}${base}/api/war/reports`, { data: { ...create, name: 'Integration disposable report v2', operation: 'version', id: reportId, expectedRevision: restoredData.revision } });
        assert.equal(version.status(), 200);
        versionId = (await version.json()).id;
        const history = await page.request.get(`${origin}${base}/api/war/reports/id/${reportId}/history?limit=10`);
        assert.equal(history.status(), 200);
        assert.ok((await history.json()).length >= 3);
        const eligible = snapshot.attacks.members.find((member: any) => member.effectiveShares > 0);
        assert.ok(eligible, 'populated trusted report has a payable synthetic member');
        const staleAccept = await page.request.post(`${origin}${base}/api/war/payouts`, { data: { name: create.name, action: 'accept', reportId, expectedReportRevision: 1, budget: 100, remainder: 0, distribution: [{ memberId: eligible.attackerId, amount: 100, shares: 1, enabled: true }] } });
        assert.equal(staleAccept.status(), 409, 'stale viewed report cannot freeze payouts onto a newer revision');
        const accepted = await page.request.post(`${origin}${base}/api/war/payouts`, { data: { name: create.name, action: 'accept', reportId, expectedReportRevision: restoredData.revision, budget: 100, remainder: 0, distribution: [{ memberId: eligible.attackerId, amount: 100, shares: 1, enabled: true }] } });
        assert.equal(accepted.status(), 200);
        assert.equal((await accepted.json()).payout.distribution[0].paid, false);
        assert.equal((await page.request.post(`${origin}${base}/api/war/reports`, { data: { ...create, operation: 'replace', id: reportId, expectedRevision: restoredData.revision } })).status(), 409, 'accepted payout history cannot be replaced');
        await page.goto(`${origin}${base}/war?reportId=${reportId}`);
        await page.getByRole('button', { name: `Confirm paid for ${eligible.member}`, exact: true }).waitFor();
        await page.route('**/api/war/payouts', async (route) => { const persisted = await route.fetch(); assert.equal(persisted.status(), 200); await route.abort('failed'); }, { times: 1 });
        await page.getByRole('button', { name: `Confirm paid for ${eligible.member}`, exact: true }).click();
        await page.getByRole('alert').filter({ hasText: /Payment state changed or could not be verified/ }).waitFor();
        assert.equal(await page.locator('a[href*="addMoneyTo="]').count(), 0, 'unknown acknowledgement removes money links');
        const confirmed = (await pool.query('SELECT data FROM reports WHERE id=$1', [reportId])).rows[0].data.payout.distribution[0];
        assert.equal(confirmed.paid, true);
        assert.equal(confirmed.paymentRevision, 1);
        assert.equal(confirmed.paymentHistory.length, 1);
        await page.reload();
        await page.getByRole('button', { name: `Correct status for ${eligible.member}`, exact: true }).waitFor();
        assert.equal(await page.locator('a[href*="addMoneyTo="]').count(), 0, 'reconciled paid member cannot be paid again');
        const staleConfirmation = await page.request.post(`${origin}${base}/api/war/payouts`, { data: { name: create.name, action: 'confirm', memberId: eligible.attackerId, expectedRevision: 0 } });
        assert.equal(staleConfirmation.status(), 409);
        const raw = await page.request.get(`${origin}${base}/api/war/raw-events?kind=attacks&from=1&to=100&limit=3`);
        assert.equal(raw.status(), 200);
        const rawPage = await raw.json();
        assert.equal(rawPage.rows.length, 3);
        assert.ok(rawPage.nextCursor);
        const next = await page.request.get(`${origin}${base}/api/war/raw-events?kind=attacks&from=1&to=100&limit=3&cursor=${rawPage.nextCursor}`);
        assert.equal(next.status(), 200);
        assert.ok(!(await next.json()).rows.some((row: any) => rawPage.rows.some((prior: any) => prior.id === row.id)));
        const second = await context.newPage();
        second.on('pageerror', error => errors.push(error.message));
        await second.goto(`${origin}${base}/tools/dashboard`);
        await second.locator('[data-dashboard]').waitFor();
        await second.getByRole('button', { name: 'Refresh dashboard', exact: true }).waitFor();
        const dash = await second.request.get(`${origin}${base}/api/dashboard`);
        assert.equal(dash.status(), 200);
        const dashboard = await dash.json();
        assert.equal(dashboard.faction.id, 55523);
        if (process.env.ARCHIVE_VISUAL_REVIEW === '1') {
            const screens = [['library', '/'], ['guide-detail', '/guides/integration-disposable-guide'], ['roster', '/roster'], ['admin', '/admin'], ['dashboard', '/tools/dashboard'], ['accolades', `/war/accolades?reportId=${reportId}`]];
            for (const width of [320, 1440]) for (const [name, path] of screens) {
                await page.setViewportSize({ width, height: 900 });
                await page.goto(`${origin}${base}${path}`);
                await page.waitForFunction(() => document.documentElement.dataset.effects === 'off');
                await layout(page, `${name}-${width}-off`);
                await page.getByRole('switch').click();
                await page.waitForFunction(() => document.documentElement.dataset.effects === 'on');
                await layout(page, `${name}-${width}-on`);
                await page.getByRole('switch').click();
            }
        }
        for (const size of [{ width: 320, height: 780, name: '320' }, { width: 390, height: 844, name: '390' }, { width: 667, height: 320, name: 'landscape' }]) {
            await page.setViewportSize(size);
            await page.goto(`${origin}${base}/war`);
            await page.getByRole('button', { name: 'View report', exact: true }).waitFor();
            if (size.name === '390') {
                await page.getByRole('button', { name: 'Open Integration disposable report', exact: true }).click();
                await page.getByRole('button', { name: 'Show charts', exact: true }).click();
                await page.locator('.recharts-surface').first().waitFor();
            }
            await layout(page, `war-${size.name}`);
            await page.goto(`${origin}${base}/tools/dashboard`);
            await page.locator('[data-dashboard]').waitFor();
            await layout(page, `dashboard-${size.name}`);
        }
        await page.setViewportSize({ width: 390, height: 844 });
        await page.addStyleTag({ content: 'html {font-size:200% !important}' });
        await layout(page, 'dashboard-text200');
        await page.evaluate(() => { const script = document.createElement('script'); script.textContent = 'window.integrationUnapproved=1'; document.body.append(script); const button = document.createElement('button'); button.setAttribute('onclick', 'window.integrationHandler=1'); document.body.append(button); button.click(); });
        assert.equal(await page.evaluate(() => (window as any).integrationUnapproved), undefined);
        assert.equal(await page.evaluate(() => (window as any).integrationHandler), undefined);
        const violations = await page.evaluate(() => (window as any).__csp);
        assert.ok(violations.some((event: any) => event.directive === 'script-src-elem'));
        assert.ok(violations.some((event: any) => event.directive === 'script-src-attr'));
        await page.goto(`${origin}${base}/guides/integration-disposable-guide/edit`);
        await page.getByLabel('Title', { exact: true }).fill('Unsaved after expiry');
        await pool.query('UPDATE sessions SET expires_at=$2 WHERE id=$1', [payload.sid, Date.now() - 1]);
        const expiredEvents = await denied(page.request, '/api/admin/users', 401);
        assert.ok(expiredEvents.some(event => event.action === 'revoke' && event.outcome === 'success'));
        const expired = (await pool.query('SELECT credential,revoked_at FROM sessions WHERE id=$1', [payload.sid])).rows[0];
        assert.equal(expired.credential, null);
        assert.ok(expired.revoked_at);
        await page.getByRole('button', { name: 'Save Changes', exact: true }).click();
        await page.getByRole('link', { name: 'Sign in to continue', exact: true }).waitFor();
        assert.equal(await page.getByLabel('Title', { exact: true }).inputValue(), 'Unsaved after expiry');
        await login('/guides/integration-disposable-guide/edit');
        await page.getByRole('button', { name: 'Recover draft', exact: true }).click();
        assert.equal(await page.getByLabel('Title', { exact: true }).inputValue(), 'Unsaved after expiry');
        await second.bringToFront();
        await second.reload();
        await second.getByText(identities[0].name, { exact: true }).waitFor();
        await second.getByRole('button', { name: 'Leave', exact: true }).click();
        await second.waitForURL(`${origin}${base}/login`);
        await page.getByRole('link', { name: 'Sign in to continue', exact: true }).waitFor();
        assert.notEqual(await page.getByLabel('Title', { exact: true }).inputValue(), 'Unsaved after expiry');
        assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('rosharan-guide-draft:')).length), 0);
        await page.bringToFront();
        await login('/tools/dashboard');
        await second.goto(`${origin}${base}/tools/dashboard`);
        await second.getByText(identities[0].name, { exact: true }).waitFor();
        await login('/tools/dashboard', identities[1].key);
        await second.getByText(identities[1].name, { exact: true }).waitFor();
        const switched = await page.request.get(`${origin}${base}/api/dashboard`);
        assert.equal((await switched.json()).faction.id, 53765);
        identities[1].factionId = 999;
        await writeFile(statePath, JSON.stringify({ identities }));
        await pool.query("UPDATE sessions SET verified_at=$1 WHERE authority->>'id'='710002' AND revoked_at IS NULL", [Date.now() - 300001]);
        const rejectedRefresh = await denied(page.request, '/api/admin/users', 401);
        assert.ok(rejectedRefresh.some(event => event.action === 'refresh' && event.outcome === 'denied'));
        assert.ok(rejectedRefresh.some(event => event.action === 'revoke' && event.outcome === 'success'));
        await pool.query('REVOKE SELECT ON sessions FROM rosharan_ci_runtime');
        try {
            await denied(page.request, '/api/admin/users', 500);
        }
        finally {
            await pool.query('GRANT SELECT ON sessions TO rosharan_ci_runtime');
        }
        assert.deepEqual(errors, []);
        await context.close();
        await writeFile(`${evidence}/${base ? 'subpath' : 'root'}-metrics.json`, JSON.stringify({ metrics, errors, syntheticUpstream: true, strictCsp: true, realEncryptedSessions: true }, null, 2) + '\n');
    }
    catch (error) {
        await currentPage?.screenshot({ path: `${evidence}/${base ? 'subpath' : 'root'}-failure.png`, fullPage: true }).catch(() => { });
        throw error;
    }
    finally {
        for (const worker of workers)
            if (worker.exitCode === null)
                worker.kill('SIGKILL');
        await browser.close();
        if (server.exitCode === null) {
            const exited = once(server, 'exit');
            server.kill('SIGTERM');
            if (!await Promise.race([exited.then(() => true), delay(5000).then(() => false)])) {
                server.kill('SIGKILL');
                await exited;
            }
        }
        await pool.query("DELETE FROM guides WHERE slug='integration-disposable-guide'");
        for (const id of [reportId, versionId])
            if (id)
                await pool.query('DELETE FROM reports WHERE id=$1', [id]);
        await pool.query('DELETE FROM attacks WHERE id BETWEEN 710100 AND 710107 OR id IN(720100,720101)');
        await pool.query('DELETE FROM revives WHERE id=720200');
        await pool.query('DELETE FROM import_ownership WHERE event_id IN(720100,720101,720200)');
        await pool.query('DELETE FROM import_legacy_retention WHERE event_id=720101');
        await pool.query('DELETE FROM import_jobs WHERE user_id=ANY($1::bigint[])', [identities.map(user => user.id)]);
        await pool.query('DELETE FROM torn_shared_reservations WHERE owner_id=ANY($1::bigint[])', [identities.map(user => user.id)]);
        await pool.query('DELETE FROM torn_shared_aliases WHERE owner_id=ANY($1::bigint[])', [identities.map(user => user.id)]);
        await pool.query("DELETE FROM torn_shared_cooldowns WHERE identity IN('owner:710001','owner:710002')");
        await pool.query('DELETE FROM sessions WHERE (authority->>\'id\')::bigint=ANY($1::bigint[])', [identities.map(user => user.id)]);
        await pool.end();
        await rm(temporary, { recursive: true, force: true });
    }
});
