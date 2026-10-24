import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { isolatedDevServer } from '../helpers/isolated-dev-server.mjs';
import { report as makeReport, member } from '../exports-charts/fixtures.ts';

test('payout rows and scroll stay stable through bonus edits and permission refresh', {
  skip: process.env.PAYOUT_STABILITY_BROWSER !== '1', timeout: 180000,
}, async t => {
  const browser = await chromium.launch({ headless: true });
  const clean = Object.fromEntries(['PATH', 'HOME', 'TMPDIR', 'USER', 'SHELL'].filter(key => process.env[key]).map(key => [key, process.env[key]]));
  try {
    for (const base of ['/', '/stable-fixture/']) {
      const server = await isolatedDevServer(fileURLToPath(new URL('./fixture/', import.meta.url)), { ...clean, BASE_PATH: base });
      try {
        await server.start();
        for (const width of [1511, 1024, 375]) {
          const page = await browser.newPage({ viewport: { width, height: 793 } });
          const errors = [], writes = [];
          let hold, release;
          const report = makeReport();
          report.meta.ourFactionId = 53765;
          report.attacks.members = Array.from({ length: 16 }, (_, i) => member({ attackerId: i + 1, member: i ? `Member ${i + 1}` : 'Kaladin', effectiveShares: i ? 1 : 2 }));
          const metadata = { id: 'A', name: 'Stable war', revision: 1, trust: 'server-generated', created_at: 1, updated_at: 1, archived_at: null };
          page.on('pageerror', error => errors.push(error.message));
          await page.route('**/api/**', async route => {
            const path = new URL(route.request().url()).pathname.slice(base.length - 1);
            if (route.request().method() !== 'GET') { writes.push(path); return route.abort(); }
            if (path === '/api/users/me') {
              if (hold) await hold;
              return route.fulfill({ json: { id: 99, name: 'Test Commander', factionId: 53765, position: 'Commander', hasCredential: true, can_edit_guides: false, can_manage_permissions: false, can_manage_reports: true, can_manage_payouts: true } });
            }
            const data = path === '/api/war/reports' ? [metadata] : path.startsWith('/api/war/reports/') ? { ...report, report: metadata } : { ok: true, jobs: [] };
            return route.fulfill({ json: data });
          });
          await page.goto(`${server.origin}${base}?reportId=A`);
          const visible = locator => locator.filter({ visible: true });
          const field = label => visible(page.getByRole('textbox', { name: label, exact: true }));
          const gross = field('Cache sales ($)');
          await gross.fill('1000000000');
          const bonus = visible(page.getByRole('checkbox', { name: 'Add bonus for Kaladin', exact: true }));
          if (width >= 1024) await t.test(`desktop row geometry ${base} ${width}`, async () => {
            const row = page.locator('#war-report-payouts tbody tr').first();
            const before = await row.boundingBox();
            await bonus.check();
            await field('Bonus for Kaladin').fill('1000000');
            const after = await row.boundingBox();
            assert.ok(Math.abs(after.height - before.height) < 2, `bonus changed row height from ${before.height} to ${after.height}`);
            const money = await field('Base pay for Kaladin').evaluate(input => {
              const style = getComputedStyle(input), canvas = document.createElement('canvas');
              const context = canvas.getContext('2d'); context.font = style.font;
              return { available: input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight), text: context.measureText(input.value).width };
            });
            assert.ok(money.available >= money.text, JSON.stringify(money));
            const checkbox = await visible(page.getByRole('checkbox', { name: 'Include Kaladin in payout', exact: true })).evaluate(input => ({ visual: input.getBoundingClientRect().width, hit: input.closest('label')?.getBoundingClientRect().width ?? 0 }));
            assert.ok(checkbox.visual <= 24 && checkbox.hit >= 44, JSON.stringify(checkbox));
          });
          await t.test(`permission refresh preserves geometry and scroll ${base} ${width}`, async () => {
            if (!await bonus.isChecked()) await bonus.check();
            await field('Bonus for Kaladin').fill('1000000');
            const anchor = visible(page.getByRole('textbox', { name: 'Base pay for Member 9', exact: true }));
            await anchor.scrollIntoViewIfNeeded();
            const geometry = () => page.evaluate(() => ({ y: scrollY, height: document.documentElement.scrollHeight, payoutTop: document.querySelector('#war-report-payouts').getBoundingClientRect().top + scrollY, payoutHeight: document.querySelector('#war-report-payouts').getBoundingClientRect().height }));
            const before = await geometry();
            hold = new Promise(resolve => { release = resolve; });
            await page.evaluate(() => window.dispatchEvent(new Event('focus')));
            await page.getByText('Checking access…', { exact: true }).waitFor({ state: 'attached' });
            const pending = await geometry();
            assert.ok(Math.abs(pending.y - before.y) < 2, JSON.stringify({ before, pending }));
            assert.ok(Math.abs(pending.payoutHeight - before.payoutHeight) < 2, JSON.stringify({ before, pending }));
            assert.ok(Math.abs(pending.payoutTop - before.payoutTop) < 2, JSON.stringify({ before, pending }));
            assert.equal(await anchor.isDisabled(), true);
            assert.equal(await page.getByRole('button', { name: 'Save payouts', exact: true }).isDisabled(), true);
            hold = undefined; release();
            await page.waitForFunction(() => [...document.querySelectorAll('#war-report-payouts input')].some(input => input.checkVisibility() && !input.disabled));
            const after = await geometry();
            assert.ok(Math.abs(after.y - before.y) < 2, JSON.stringify({ before, after }));
            assert.equal(await gross.inputValue(), '1,000,000,000');
            assert.equal(await field('Bonus for Kaladin').inputValue(), '1,000,000');
          });
          if (process.env.UI_SCREENSHOT_DIR && base === '/') {
            await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true });
            await gross.scrollIntoViewIfNeeded();
            await page.screenshot({ path: join(process.env.UI_SCREENSHOT_DIR, `payout-money-${width}.png`) });
            await bonus.scrollIntoViewIfNeeded();
            await page.screenshot({ path: join(process.env.UI_SCREENSHOT_DIR, `payout-members-${width}.png`) });
          }
          hold = undefined; release?.();
          assert.deepEqual(writes, []); assert.deepEqual(errors, []);
          await page.close();
        }
      } finally { await server.close(); }
    }
  } finally { await browser.close(); }
});
