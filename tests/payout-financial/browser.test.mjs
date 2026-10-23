import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isolatedDevServer } from '../helpers/isolated-dev-server.mjs';

const enabled = process.env.PAYOUT_FINANCIAL_BROWSER === '1';
test('financial payout desktop/mobile root/subpath preserves formulas, bonus eligibility, validation and frozen views', { skip: !enabled, timeout: 180000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const base of ['', '/financial-fixture']) {
      const server = await isolatedDevServer(fileURLToPath(new URL('./fixture', import.meta.url)), { ...process.env, PAYOUT_FINANCIAL_BASE: base || '/' });
      try {
        await server.start();
        for (const width of [1440, 375]) {
          const page = await browser.newPage({ viewport: { width, height: 900 } });
          let canManage = true; const submitted = []; const errors = [];
          page.on('pageerror', error => errors.push(error.message));
          await page.route('**/api/**', async route => {
            const path = new URL(route.request().url()).pathname;
            if (path.endsWith('/users/me')) return route.fulfill({ json: { id: 99, name: 'Synthetic leader', factionId: 53765, position: canManage ? 'Commander' : 'Member', can_manage_payouts: canManage } });
            if (path.endsWith('/war/payouts')) {
              const body = route.request().postDataJSON(); submitted.push(body);
              const { applyPayoutMutation } = await import('../../src/lib/payout-service.ts');
              const report = { provenance: { trust: 'server-generated' }, meta: { ourFactionId: 53765 }, attacks: { members: [
                { attackerId: 1, member: 'Adolin', effectiveShares: 1 }, { attackerId: 2, member: 'Shallan', effectiveShares: 1 }, { attackerId: 3, member: 'Lift', effectiveShares: 0 },
              ] } };
              try { return route.fulfill({ json: { ok: true, payout: applyPayoutMutation(report, body, { id: 99, name: 'Synthetic leader', factionId: 53765, position: 'Commander' }, '2026-10-23T20:00:00Z') } }); }
              catch (error) { return route.fulfill({ status: error.status || 500, json: { error: error.message } }); }
            }
            return route.abort();
          });
          await page.goto(`${server.origin}${base}/`);
          const visible = locator => locator.filter({ visible: true });
          await page.getByLabel('Gross cache-sale cash ($)', { exact: true }).fill('1000');
          await page.getByLabel('War expenses and reimbursements ($)', { exact: true }).fill('100');
          await page.getByLabel('RA deduction (%)', { exact: true }).fill('10');
          await page.getByLabel('Faction deduction (%)', { exact: true }).fill('20');
          await visible(page.getByRole('checkbox', { name: 'Receives bonus for Lift', exact: true })).check();
          await visible(page.getByRole('textbox', { name: 'Bonus cash for Lift', exact: true })).fill('7');
          await page.getByText('Pool distributed by shares', { exact: true }).waitFor();
          assert.ok((await page.locator('main').innerText()).includes('$623'));
          const baseAmount = visible(page.getByRole('textbox', { name: 'Amount ($) for Adolin', exact: true }));
          await baseAmount.fill('-1');
          assert.equal(await baseAmount.inputValue(), '-1');
          assert.equal(await baseAmount.getAttribute('aria-invalid'), 'true');
          await page.getByRole('button', { name: 'Recalculate', exact: true }).click();
          await page.getByLabel('Faction deduction (%)', { exact: true }).fill('100');
          await page.getByRole('alert').filter({ hasText: 'strictly positive' }).waitFor();
          assert.equal(await page.getByRole('button', { name: 'Accept Payout', exact: true }).isDisabled(), true);
          await page.getByLabel('Faction deduction (%)', { exact: true }).fill('50');
          await page.getByLabel('RA deduction (%)', { exact: true }).fill('50');
          await page.getByText(/after RA \(automatic fallback\)/).waitFor();
          await page.getByLabel('Faction deduction (%)', { exact: true }).fill('20');
          await page.getByLabel('RA deduction (%)', { exact: true }).fill('10');
          await page.getByRole('button', { name: 'Accept Payout', exact: true }).click();
          await page.getByRole('button', { name: 'Saved', exact: true }).waitFor();
          assert.equal(submitted.length, 1);
          assert.ok(submitted[0].distribution.every(row => !('member' in row) && !('amount' in row) && !('calculatedBaseCash' in row) && !('baseAmountCash' in row)));
          assert.deepEqual(submitted[0].distribution.find(row => row.memberId === 3), { memberId: 3, shares: 0, enabled: true, receivesBonus: true, bonusCash: 7 });
          await visible(page.getByRole('button', { name: 'Confirm paid for Lift', exact: true })).click({ trial: true });
          assert.equal(await page.getByLabel('Gross cache-sale cash ($)', { exact: true }).isDisabled(), true);
          assert.equal(await visible(page.getByRole('textbox', { name: 'Bonus cash for Lift', exact: true })).isDisabled(), true);
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
          if (process.env.PAYOUT_FINANCIAL_EVIDENCE_DIR && ((!base && width === 1440) || (base && width === 375))) {
            await mkdir(process.env.PAYOUT_FINANCIAL_EVIDENCE_DIR, { recursive: true });
            await page.screenshot({ path: join(process.env.PAYOUT_FINANCIAL_EVIDENCE_DIR, width === 1440 ? 'financial-desktop.png' : 'financial-mobile-subpath.png'), fullPage: true });
          }
          await page.goto(`${server.origin}${base}/?faction=55523`);
          await page.getByLabel('Gross cache-sale cash ($)', { exact: true }).waitFor();
          assert.equal(await page.getByLabel('RA deduction (%)', { exact: true }).count(), 0);
          canManage = false;
          await page.goto(`${server.origin}${base}/?mode=saved`);
          await page.getByText('Financial breakdown', { exact: true }).waitFor();
          assert.equal(await page.getByRole('textbox').count(), 0);
          assert.equal(await page.getByRole('button', { name: /Confirm paid|Accept Payout/ }).count(), 0);
          canManage = true;
          await page.goto(`${server.origin}${base}/?mode=legacy`);
          await page.getByText('Old name', { exact: false }).first().waitFor();
          assert.equal(await page.getByRole('textbox').count(), 0);
          assert.equal(await page.getByRole('button', { name: /Confirm paid|Accept Payout/ }).count(), 0);
          assert.deepEqual(errors, []);
          console.log(JSON.stringify({ base: base || '/', width, accepted: true, zeroShareBonus: true, fallback: true, legacyReadOnly: true }));
          await page.close();
        }
      } finally { await server.close(); }
    }
  } finally { await browser.close(); }
});
