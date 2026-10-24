import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolve } from 'node:path';

// Offline real AdminPanel/PermissionStore integration. Bundle locally and inject
// into about:blank; replace only HTTP and the shared-session notification sink.
test('AdminPanel publishes recovered permission writes exactly once after Recheck', { skip: process.env.PERMISSION_UI_CONTRACT !== '1', timeout: 15000 }, async () => {
  const { build } = await import('esbuild');
  const { chromium } = await import('playwright');
  const bundle = await build({
    stdin: { contents: `import { createRoot } from 'react-dom/client'; import AdminPanel from './src/components/AdminPanel'; createRoot(document.getElementById('app')).render(<AdminPanel />);`, resolveDir: resolve('.'), loader: 'tsx' },
    bundle: true, write: false, format: 'iife', jsx: 'automatic',
    define: { 'import.meta.env.BASE_URL': '"/"', 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'session-notification-sink', setup(builder) {
      builder.onResolve({ filter: /\/client-session$/ }, () => ({ path: 'notification-sink', namespace: 'fixture' }));
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export async function notifySessionChanged(reason) { if(reason === "permissions") window.permissionNotifications++; }' }));
    } }],
  });
  const browser = await chromium.launch({ headless: true });
  try {
    for (const immediateReadFails of [true, false]) {
      const page = await browser.newPage();
      page.setDefaultTimeout(5000);
      const requests: string[] = [];
      page.on('request', request => requests.push(request.url()));
      await page.route('**/*', route => route.abort());
      await page.setContent('<html><body><div id="app"></div></body></html>');
      await page.evaluate(({ immediateReadFails }) => {
        const fixture = window as any;
        fixture.permissionNotifications = 0;
        fixture.permission = false;
        fixture.failRead = false;
        fixture.posts = 0;
        window.fetch = async (input, options) => {
          const url = String(input);
          if (url.endsWith('/api/admin/users')) {
            if (options?.method === 'POST') {
              fixture.posts++;
              fixture.permission = true;
              fixture.failRead = immediateReadFails;
              return Response.json({ success: true });
            }
            if (fixture.failRead) return Response.json({ error: 'synthetic read failure' }, { status: 503 });
            return Response.json([{ id: 100, can_edit_guides: fixture.permission }]);
          }
          if (!/\/api\/torn\/faction\/\d+\/members$/.test(url)) throw new Error(`Unexpected request ${url}`);
          return Response.json({ members: url.includes('/55523/') ? [{ id: 100, name: 'Kaladin', level: 50, position: 'Knight', days_in_faction: 20,
            status: { state: 'Okay', description: 'Okay' }, last_action: { status: 'Online', relative: 'Now', timestamp: 1 },
            is_revivable: true, is_on_wall: false, is_in_oc: false, has_early_discharge: false }] : [] });
        };
      }, { immediateReadFails });
      await page.addScriptTag({ content: bundle.outputFiles[0].text });
      const check = page.getByRole('checkbox', { name: 'Allow Kaladin to edit guides' }).first();
      await check.waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll<HTMLInputElement>('input[type=checkbox]')].some(input => !input.disabled));
      assert.equal(await page.evaluate(() => (window as any).permissionNotifications), 0);
      await check.click();
      if (immediateReadFails) {
        await page.getByText(/Cannot confirm permission/).first().waitFor();
        assert.equal(await check.isChecked(), false);
        assert.equal(await check.isDisabled(), true);
        assert.equal(await page.evaluate(() => (window as any).permissionNotifications), 0);
        await page.getByRole('button', { name: 'Recheck permissions' }).click();
        await page.getByRole('alert').filter({ hasText: /Cannot load this list right now/ }).waitFor();
        assert.equal(await page.evaluate(() => (window as any).permissionNotifications), 0);
        await page.evaluate(() => { (window as any).failRead = false; });
        await page.getByRole('button', { name: 'Recheck permissions' }).click();
      }
      await page.waitForFunction(() => (window as any).permissionNotifications > 0, undefined, { timeout: 3000 });
      assert.equal(await check.isChecked(), true);
      assert.equal(await check.isDisabled(), false);
      assert.equal(await page.evaluate(() => (window as any).permissionNotifications), 1);
      await page.getByRole('button', { name: 'Recheck permissions' }).click();
      await page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent === 'Recheck permissions' && !button.disabled));
      assert.equal(await page.evaluate(() => (window as any).permissionNotifications), 1);
      assert.equal(await page.evaluate(() => (window as any).posts), 1);
      assert.deepEqual(requests, [], 'fixture must not make network requests');
      await page.close();
    }
  } finally { await browser.close(); }
});
