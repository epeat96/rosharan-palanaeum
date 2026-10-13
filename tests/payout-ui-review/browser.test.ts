import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.PAYOUT_BROWSER_BASE_URL;
test('real React parent retains accepted/confirmed payouts and isolates held A mutations from B', { skip: !base, timeout: 90000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const member = { attackerId: 1, member: 'Same member', rank: 'Knight', total: 1, totalValid: 1, totalInvalid: 0,
    inside: 1, validOutside: 0, invalidOutside: 0, defensiveHosps: 0, defensiveRevives: 0, offensiveRevives: 0,
    validScore: 1, shareTier: 'standard', deviationPct: 0, effectiveShares: 1, losses: 0 };
  const plan = (budget: number, paid = false) => ({ budget, remainder: 0, distribution: [
    { memberId: 1, member: 'Same member', shares: 1, amount: budget, enabled: true, paid, paymentRevision: paid ? 1 : 0 },
  ] });
  const report = () => ({ meta: { ourFactionId: 55523, opposingFactionName: 'Fixture', factionMeanValidScore: 1,
    totalDefensiveHosps: 0, totalDefensiveRevives: 0, totalOffensiveRevives: 0 },
    attacks: { total: 1, totalValid: 1, totalInvalid: 0, inside: 1, validOutside: 0, invalidOutside: 0, uniqueAttackers: 1, members: [member], raw: [] },
    revives: { total: 0, successful: 0, failed: 0, uniqueRevivers: 0, members: [], raw: [] } });
  const reports: any = { A: report(), B: { ...report(), payout: plan(20) }, Draft500: report(), Draftnetwork: report() };
  let heldAction: string | undefined, release: (() => void) | undefined, heldStarted: (() => void) | undefined;
  let conflict = false;
  let uncertainty: '500' | 'network' | undefined, committed = true;
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(base!).origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (url.pathname === '/api/users/me') return route.fulfill({ json: { id: 12345, name: 'Fixture leader', factionId: 55523, can_manage_reports: true, can_manage_payouts: true } });
    if (url.pathname === '/api/war/reports') return route.fulfill({ json: ['A', 'B', 'Draft500', 'Draftnetwork'].map((name, created_at) => ({ name, created_at })) });
    if (url.pathname.startsWith('/api/war/reports/')) return route.fulfill({ json: reports[decodeURIComponent(url.pathname.split('/').at(-1)!)] });
    if (url.pathname === '/api/war/payouts') {
      const body = route.request().postDataJSON();
      if (heldAction === body.action) { heldStarted?.(); await new Promise<void>(resolve => { release = resolve; }); }
      if (conflict) return route.fulfill({ status: 409, json: { error: 'Payment state changed. Reload.' } });
      const budget = body.action === 'accept' ? body.budget : reports[body.name].payout.budget;
      const payout = plan(budget, body.action === 'confirm');
      payout.distribution[0].paymentRevision = body.action === 'accept' ? 0 : reports[body.name].payout.distribution[0].paymentRevision + 1;
      if (!uncertainty || committed) reports[body.name].payout = payout;
      if (uncertainty === '500') return route.fulfill({ status: 500, json: { error: 'Payout could not be saved. Retry or reload the report.' } });
      if (uncertainty === 'network') return route.abort('connectionreset');
      return route.fulfill({ json: { ok: true, payout: reports[body.name].payout } });
    }
    throw new Error(`Unexpected fixture API ${url.pathname}`);
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first();
  const links = () => page.locator('a').filter({ hasText: /^Open payment$/ });
  async function waitLinks(amount: number | null, paid = false) {
    await page.waitForFunction(({ amount, paid }) => {
      const links = [...document.querySelectorAll('a')].filter(a => a.textContent === 'Open payment');
      return paid ? links.length === 0 : links.length === 2 && links.every(a => amount === null
        ? !a.hasAttribute('href') && a.getAttribute('aria-disabled') === 'true'
        : a.getAttribute('href')?.endsWith(`money=${amount}`));
    }, { amount, paid });
  }
  async function toggle() { await button('Raw Data').click(); await page.getByRole('heading', { name: 'Raw Attacks' }).waitFor(); await button('Summary').click(); await page.getByText('Total Budget ($):', { exact: true }).waitFor(); }
  async function holdAcrossB(action: 'confirm' | 'correct') {
    heldAction = action;
    const started = new Promise<void>(resolve => { heldStarted = resolve; });
    if (action === 'correct') { await button('Correct status').click(); await page.getByLabel(/Correction reason/).fill('Fixture transfer reversed'); }
    await button(action === 'confirm' ? 'Confirm paid' : 'Record correction as unpaid').click(); await started;
    await button('B').click(); await waitLinks(20);
    const completed = page.waitForResponse(response => response.url().endsWith('/api/war/payouts') && response.request().postDataJSON().action === action);
    heldAction = undefined; release?.(); await completed;
    await toggle(); await waitLinks(20);
    assert.equal(await page.getByText('Payment confirmed.', { exact: true }).count(), 0);
    await button('A').click(); await waitLinks(action === 'confirm' ? null : 10, action === 'confirm');
  }
  try {
    await page.goto(base!); await button('A').click();
    await page.getByPlaceholder('0', { exact: true }).fill('10'); await button('🔄 Recalculate').click(); await button('✅ Accept Payout').click();
    await waitLinks(10); await toggle(); await waitLinks(10);
    assert.equal(await page.getByPlaceholder('0', { exact: true }).isDisabled(), true);
    assert.equal(await links().first().getAttribute('target'), '_blank');
    await holdAcrossB('confirm'); await toggle(); await waitLinks(null, true);
    await holdAcrossB('correct'); await toggle(); await waitLinks(10);
    await button('Confirm paid').click(); await waitLinks(null, true); await toggle(); await waitLinks(null, true);
    await button('Correct status').click(); await page.getByLabel(/Correction reason/).fill('Fixture correction');
    await button('Record correction as unpaid').click(); await waitLinks(10);
    conflict = true; await button('Confirm paid').click(); await waitLinks(null);
    await toggle(); await waitLinks(null);
    await button('A').click(); await waitLinks(10);
    conflict = false;
    for (const mode of ['500', 'network'] as const) {
      uncertainty = mode; committed = true;
      await button('Confirm paid').click();
      await page.getByRole('alert').filter({ hasText: /Payment actions are disabled/ }).waitFor(); await waitLinks(null);
      assert.equal(await button('Confirm paid').isDisabled(), true);
      assert.equal(await page.getByText(/Payment status was not changed/).count(), 0);
      await toggle(); await waitLinks(null);
      await button('A').click(); await waitLinks(null, true);
      assert.equal(await button('Correct status').isDisabled(), false);
      uncertainty = undefined;
      await button('Correct status').click(); await page.getByLabel(/Correction reason/).fill('Fixture correction');
      await button('Record correction as unpaid').click(); await waitLinks(10);

      // Lost acknowledgement while Summary is unmounted in Raw.
      uncertainty = mode; heldAction = 'confirm';
      const started = new Promise<void>(resolve => { heldStarted = resolve; });
      await button('Confirm paid').click(); await started; await button('Raw Data').click();
      heldAction = undefined; release?.();
      await button('Summary').click(); await waitLinks(null);
      await button('B').click(); await waitLinks(20); await toggle(); await waitLinks(20);
      await button('A').click(); await waitLinks(null, true);
      uncertainty = undefined;
      await button('Correct status').click(); await page.getByLabel(/Correction reason/).fill('Fixture correction');
      await button('Record correction as unpaid').click(); await waitLinks(10);

      // A's failure completes in B; only A's retained parent entry is locked.
      uncertainty = mode; heldAction = 'confirm';
      const startedInA = new Promise<void>(resolve => { heldStarted = resolve; });
      await button('Confirm paid').click(); await startedInA; await button('B').click(); await waitLinks(20);
      const completed = new Promise<void>(resolve => {
        const listener = (request: import('playwright').Request) => {
          if (request.url().endsWith('/api/war/payouts')) { page.off('requestfinished', listener); page.off('requestfailed', listener); resolve(); }
        };
        page.on('requestfinished', listener); page.on('requestfailed', listener);
      });
      heldAction = undefined; release?.(); await completed;
      await toggle(); await waitLinks(20);
      assert.equal(await page.getByText(/Payout outcome could not be verified/).count(), 0);
      await button('A').click(); await waitLinks(null, true);

      // No commit: preserve draft, reconcile by reload, then retry.
      const draftName = `Draft${mode}`; await button(draftName).click();
      await page.getByPlaceholder('0', { exact: true }).fill('10'); await button('🔄 Recalculate').click();
      committed = false; await button('✅ Accept Payout').click();
      await page.getByRole('alert').filter({ hasText: /Payment actions are disabled/ }).waitFor();
      assert.equal(await page.getByPlaceholder('0', { exact: true }).inputValue(), '10');
      assert.equal(await button('Retry Accept Payout').isDisabled(), true);
      await waitLinks(null);
      const reloaded = page.waitForResponse(response => response.url().endsWith(`/api/war/reports/${draftName}`));
      await button(draftName).click(); await reloaded;
      await page.waitForFunction(() => document.querySelector('button') !== null && !document.querySelector('[role=alert]'));
      assert.equal(await page.getByPlaceholder('0', { exact: true }).inputValue(), '10', 'same-report reload preserves draft');
      uncertainty = undefined; committed = true; await button('✅ Accept Payout').click(); await waitLinks(10);
      await button('A').click(); await waitLinks(null, true);
      await button('Correct status').click(); await page.getByLabel(/Correction reason/).fill('Fixture correction');
      await button('Record correction as unpaid').click(); await waitLinks(10);
    }
    if (process.env.PAYOUT_BROWSER_SCREENSHOT) await page.screenshot({ path: process.env.PAYOUT_BROWSER_SCREENSHOT, fullPage: true });
    assert.deepEqual(errors, []);
  } finally { release?.(); await browser.close(); }
});
