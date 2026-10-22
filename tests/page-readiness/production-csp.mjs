// Uses a compiled synthetic fixture in process; never opens a server port.
import assert from 'node:assert/strict';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { resolve, extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
const output = resolve(process.argv[2] || 'release-evidence/page-readiness/production');
const probe = join(output, 'server/readiness-probe.mjs');
await writeFile(probe, `${await readFile(join(output, 'server/entry.mjs'), 'utf8')}\nexport { app as readinessApp };\n`);
process.env.ASTRO_NODE_AUTOSTART = 'disabled';
let browser;
try {
  const { readinessApp } = await import(pathToFileURL(probe).href);
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => localStorage.setItem('rosharan-effects:v1:/', 'off'));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (/Content Security Policy|Refused to/.test(message.text())) errors.push(message.text()); });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://readiness.invalid') return route.abort();
    if (url.pathname === '/api/users/me') return route.fulfill({ json: { id: 999, name: 'Archive fixture', factionId: 55523, position: 'Leader', hasCredential: true, can_edit_guides: true, can_manage_reports: true, can_manage_payouts: true, can_manage_permissions: true } });
    if (['/', '/login'].includes(url.pathname)) {
      const response = await readinessApp.render(new Request(url));
      assert.equal(response.status, 200);
      const csp = response.headers.get('content-security-policy');
      assert.ok(csp?.includes("script-src 'self'"));
      assert.equal(csp.includes("script-src 'self' 'unsafe-inline'"), false);
      return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
    }
    const path = resolve(output, 'client', `.${url.pathname}`);
    assert.ok(path.startsWith(join(output, 'client') + '/'));
    try { return route.fulfill({ body: await readFile(path), contentType: ({ '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp' })[extname(path)] || 'application/octet-stream' }); }
    catch { return route.fulfill({ status: 404, body: 'Missing fixture asset' }); }
  });
  for (const path of ['/login', '/']) {
    await page.goto(`http://readiness.invalid${path}`);
    await page.locator('[data-page-loading][data-state="ready"]').waitFor();
    assert.equal(await page.locator('[data-page-content]').isVisible(), true);
    if (path === '/login') await page.getByLabel('Torn API key', { exact: true }).fill('synthetic-not-submitted');
    else await page.getByRole('link', { name: 'Add New Guide', exact: true }).waitFor();
  }
  assert.deepEqual(errors, []);
  console.log('PASS compiled production CSP login/library hydration and same-origin prepaint asset');
} finally { await browser?.close(); await rm(probe, { force: true }); }
