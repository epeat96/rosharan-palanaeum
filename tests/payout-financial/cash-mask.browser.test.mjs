import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { isolatedDevServer } from '../helpers/isolated-dev-server.mjs';

test('payout cash masks preserve editing, replace default zeros, and submit exact unformatted dollars', {
  skip: process.env.PAYOUT_FINANCIAL_BROWSER !== '1', timeout: 180000,
}, async () => {
  const server = await isolatedDevServer(fileURLToPath(new URL('./fixture', import.meta.url)), { ...process.env, PAYOUT_FINANCIAL_BASE: '/' });
  const browser = await chromium.launch({ headless: true });
  try {
    await server.start();
    for (const width of [1440, 375]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const submitted = [], errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/api/**', async route => {
        if (new URL(route.request().url()).pathname.endsWith('/users/me')) return route.fulfill({ json: { can_manage_payouts: true } });
        const body = route.request().postDataJSON(); submitted.push(body);
        const { applyPayoutMutation } = await import('../../src/lib/payout-service.ts');
        const report = { provenance: { trust: 'server-generated' }, meta: { ourFactionId: 53765 }, attacks: { members: [
          { attackerId: 1, member: 'Adolin', effectiveShares: 1 }, { attackerId: 2, member: 'Shallan', effectiveShares: 1 }, { attackerId: 3, member: 'Lift', effectiveShares: 0 },
        ] } };
        const payout = applyPayoutMutation(report, body, { id: 99, name: 'Synthetic leader', factionId: 53765, position: 'Commander' }, '2026-10-23T20:00:00Z');
        await route.fulfill({ json: { ok: true, payout } });
      });
      await page.goto(`${server.origin}/`);
      const field = label => page.getByRole('textbox', { name: label, exact: true }).filter({ visible: true });
      const gross = field('Gross cache-sale cash ($)');
      await gross.waitFor();
      await gross.fill('1234567');
      assert.equal(await gross.inputValue(), '1,234,567');
      await gross.evaluate(input => input.setSelectionRange(3, 3));
      await gross.pressSequentially('9');
      assert.equal(await gross.inputValue(), '12,934,567');
      assert.equal(await gross.evaluate(input => input.selectionStart), 4);
      await gross.fill('1234');
      await gross.evaluate(input => input.setSelectionRange(2, 2));
      await gross.press('Backspace');
      assert.equal(await gross.inputValue(), '234');
      assert.equal(await gross.evaluate(input => input.selectionStart), 0);
      await gross.fill('1234');
      await gross.evaluate(input => input.setSelectionRange(1, 1));
      await gross.press('Delete');
      assert.equal(await gross.inputValue(), '134');
      assert.equal(await gross.evaluate(input => input.selectionStart), 1);
      await gross.fill('1234567');
      await gross.evaluate(input => input.setSelectionRange(2, 6));
      await gross.pressSequentially('9');
      assert.equal(await gross.inputValue(), '19,567');
      assert.equal(await gross.evaluate(input => input.selectionStart), 2);

      const expenses = field('War expenses and reimbursements ($)');
      assert.equal(await expenses.inputValue(), '0');
      await expenses.focus();
      await expenses.evaluate(input => input.setSelectionRange(0, 0));
      await page.keyboard.insertText('5');
      assert.equal(await expenses.inputValue(), '5');
      await expenses.fill('0');
      await expenses.click(); await expenses.press('End'); await expenses.pressSequentially('25000');
      assert.equal(await expenses.inputValue(), '25,000');
      await expenses.fill('0');
      await expenses.press('Home'); await expenses.pressSequentially('5');
      assert.equal(await expenses.inputValue(), '5');
      await expenses.fill('25000');
      const ra = field('RA deduction (%)');
      await ra.focus(); await ra.evaluate(input => input.setSelectionRange(0, 0));
      await page.keyboard.insertText('5');
      assert.equal(await ra.inputValue(), '5');
      await ra.fill('0');
      await ra.click(); await ra.press('End'); await ra.pressSequentially('10');
      assert.equal(await ra.inputValue(), '10');
      const faction = field('Faction deduction (%)');
      await faction.click(); await faction.pressSequentially('20');
      assert.equal(await faction.inputValue(), '20');
      await page.getByRole('checkbox', { name: 'Receives bonus for Lift', exact: true }).filter({ visible: true }).check();
      const bonus = field('Bonus cash for Lift');
      await bonus.click(); await bonus.press('End'); await bonus.pressSequentially('5000');
      assert.equal(await bonus.inputValue(), '5,000');

      // Touch keyboards emit beforeinput/input without desktop keydown. Model
      // the native deletion between those events and exercise React's real mask.
      for (const [inputType, position, expected, caret] of [
        ['deleteContentBackward', 2, '234', 0], ['deleteContentForward', 1, '134', 1],
      ]) {
        await gross.fill('1234');
        await gross.evaluate((input, { inputType, position }) => {
          input.setSelectionRange(position, position);
          input.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType }));
          const index = inputType === 'deleteContentBackward' ? position - 1 : position;
          const value = input.value.slice(0, index) + input.value.slice(index + 1);
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
          input.setSelectionRange(index, index);
          input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
        }, { inputType, position });
        assert.equal(await gross.inputValue(), expected);
        assert.equal(await gross.evaluate(input => input.selectionStart), caret);
      }
      await gross.fill('1234');
      await gross.evaluate(input => {
        input.setSelectionRange(1, 2);
        input.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'deleteContentBackward' }));
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '1234');
        input.setSelectionRange(1, 1);
        input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
      });
      assert.equal(await gross.inputValue(), '1,234', 'deleting a selected separator must not remove an adjacent digit');
      await expenses.fill('0');
      await expenses.evaluate(input => {
        input.setSelectionRange(0, 0);
        input.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertFromPaste' }));
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '25,0000');
        input.setSelectionRange(6, 6);
        input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
      });
      assert.equal(await expenses.inputValue(), '25,000', 'paste with null event data must replace the default zero');

      for (const invalid of ['-1000', '1.50', '1e6']) {
        await gross.fill(invalid);
        assert.equal(await gross.inputValue(), invalid);
        assert.equal(await gross.getAttribute('aria-invalid'), 'true');
      }
      await gross.fill('9007199254740992');
      assert.equal(await gross.inputValue(), '9,007,199,254,740,992');
      assert.equal(await gross.getAttribute('aria-invalid'), 'true');
      await gross.fill(''); assert.equal(await gross.inputValue(), '');
      assert.equal(await page.getByRole('button', { name: 'Accept Payout', exact: true }).isDisabled(), true);
      await gross.fill('1,250,000');
      assert.equal(await gross.inputValue(), '1,250,000');
      const amount = field('Amount ($) for Adolin');
      await amount.fill('12345');
      assert.equal(await amount.inputValue(), '12,345');
      await page.getByRole('button', { name: 'Accept Payout', exact: true }).click();
      await page.getByRole('button', { name: 'Saved', exact: true }).waitFor();
      assert.equal(submitted.length, 1);
      assert.deepEqual(submitted[0].financial, { version: 1, grossCash: 1250000, expensesCash: 25000, raBasisPoints: 1000, factionBasisPoints: 2000 });
      assert.equal(submitted[0].distribution.find(row => row.memberId === 1).baseAmountOverrideCash, 12345);
      assert.equal(submitted[0].distribution.find(row => row.memberId === 3).bonusCash, 5000);
      assert.equal(await gross.inputValue(), '1,250,000');
      assert.equal(await gross.isDisabled(), true);
      assert.equal(await amount.inputValue(), '12,345');
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); await server.close(); }
});
