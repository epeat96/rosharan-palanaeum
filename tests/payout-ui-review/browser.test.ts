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
  const reports: any = { A: report(), B: { ...report(), payout: plan(20) }, Draft500: report(), Draftnetwork: report(), PendingDraftBefore: report(), PendingDraftAfter: report() };
  let heldAction: string | undefined, release: (() => void) | undefined, heldStarted: (() => void) | undefined;
  let holdAfterCommit = false;
  let requestCount = 0;
  let conflict = false;
  let permissionsUnavailable = false;
  let uncertainty: '500' | 'network' | undefined, committed = true;
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(base!).origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (url.pathname === '/api/users/me') return permissionsUnavailable ? route.fulfill({status:503,json:{error:'Unavailable'}}) : route.fulfill({ json: { id: 12345, name: 'Fixture leader', factionId: 55523, can_manage_reports: true, can_manage_payouts: true } });
    if (url.pathname === '/api/war/import-jobs') return route.fulfill({json:{ok:true,jobs:[]}});
    if (url.pathname === '/api/war/reports') return route.fulfill({ json: Object.keys(reports).map((name, created_at) => ({ id:name,name,revision:1,created_at,updated_at:created_at,archived_at:null,war_result:'unknown' })) });
    if (url.pathname.startsWith('/api/war/reports/id/')) {const name=decodeURIComponent(url.pathname.split('/').at(-1)!);return route.fulfill({json:{...reports[name],report:{id:name,name,revision:1,created_at:1,updated_at:1,archived_at:null}}});}
    if (url.pathname === '/api/war/payouts') {
      const body = route.request().postDataJSON();
      requestCount++;
      if (heldAction === body.action && !holdAfterCommit) { heldStarted?.(); await new Promise<void>(resolve => { release = resolve; }); }
      if (conflict) return route.fulfill({ status: 409, json: { error: 'Payment state changed. Reload.' } });
      const budget = body.action === 'accept' ? body.budget : reports[body.name].payout.budget;
      const payout = plan(budget, body.action === 'confirm');
      payout.distribution[0].paymentRevision = body.action === 'accept' ? 0 : reports[body.name].payout.distribution[0].paymentRevision + 1;
      if (!uncertainty || committed) reports[body.name].payout = payout;
      if (heldAction === body.action && holdAfterCommit) { heldStarted?.(); await new Promise<void>(resolve => { release = resolve; }); }
      if (uncertainty === '500') return route.fulfill({ status: 500, json: { error: 'Payout could not be saved. Retry or reload the report.' } });
      if (uncertainty === 'network') return route.abort('connectionreset');
      return route.fulfill({ json: { ok: true, payout: reports[body.name].payout } });
    }
    throw new Error(`Unexpected fixture API ${url.pathname}`);
  });
  const button = (name: string) => {
    if (Object.hasOwn(reports,name)) return page.getByRole('button',{name:`Open ${name}`,exact:true});
    const label=name.replace(/^[^A-Za-z]+/u,'').replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    return page.getByRole('button').filter({hasText:new RegExp(`^(?:[^A-Za-z]+)?${label}$`,'i')}).filter({visible:true}).first();
  };
  const links = () => page.locator('a').filter({ hasText: /^Open payment$/ });
  async function waitLinks(amount: number | null, paid = false) {
    await page.waitForFunction(({ amount, paid }) => {
      const links = [...document.querySelectorAll('a')].filter(a => a.textContent === 'Open payment');
      return paid ? links.length === 0 : links.length === 2 && links.every(a => amount === null
        ? !a.hasAttribute('href') && a.getAttribute('aria-disabled') === 'true'
        : a.getAttribute('href')?.endsWith(`money=${amount}`));
    }, { amount, paid });
  }
  async function toggle() { await button('Raw Data').click(); await page.getByText('Raw events are unavailable because this report has no verified source range.',{exact:true}).waitFor(); await button('Summary').click(); await page.getByText('Total Budget ($):', { exact: true }).waitFor(); }
  async function observePaymentHrefs() {
    await page.evaluate(() => {
      const state = window as typeof window & { payoutRestoredLinks?: string[]; payoutObserver?: MutationObserver };
      state.payoutRestoredLinks = [];
      state.payoutObserver = new MutationObserver(() => {
        state.payoutRestoredLinks!.push(...[...document.querySelectorAll<HTMLAnchorElement>('a[href*="addMoneyTo="]')].map(link => link.href));
      });
      state.payoutObserver.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['href'] });
    });
  }
  async function assertNoRestoredLinks() {
    const restoredLinks = await page.evaluate(() => {
      const state = window as typeof window & { payoutRestoredLinks?: string[]; payoutObserver?: MutationObserver };
      state.payoutObserver?.disconnect(); return state.payoutRestoredLinks;
    });
    assert.deepEqual(restoredLinks, [], 'ACK must not transiently restore an old unpaid href before effects synchronize');
  }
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
    heldAction = 'confirm'; holdAfterCommit = true;
    const committedStart = new Promise<void>(resolve => { heldStarted = resolve; });
    await button('Confirm paid').click(); await committedStart;
    assert.equal(reports.A.payout.distribution[0].paid, true, 'dummy API committed before ACK');
    const countBeforeRemount = requestCount;
    await toggle();
    assert.equal(await links().first().getAttribute('href'), null, 'before ACK, remounted Summary must not offer the old transfer');
    assert.equal(await button('Confirm paid').isDisabled(), true);
    assert.equal(requestCount, countBeforeRemount);
    await button('B').click(); await waitLinks(20);
    await button('A').click(); await waitLinks(null, true);
    assert.equal(await button('Correct status').isDisabled(), true, 'authoritative reload cannot release pending');
    await observePaymentHrefs();
    const acknowledged = page.waitForResponse(response => response.url().endsWith('/api/war/payouts'));
    heldAction = undefined; holdAfterCommit = false; release?.(); await acknowledged;
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Correct status' && !b.disabled));
    await assertNoRestoredLinks();
    await button('Correct status').click(); await page.getByLabel(/Correction reason/).fill('Reset held confirmation');
    await button('Record correction as unpaid').click(); await waitLinks(10);
    assert.equal(await page.getByPlaceholder('0', { exact: true }).isDisabled(), true);
    assert.equal(await links().first().getAttribute('target'), '_blank');
    // Each operation stays blocked throughout real React unmounts and saved-report
    // navigation; exercise both pre-COMMIT and post-COMMIT held acknowledgements.
    for (const afterCommit of [false, true]) for (const action of ['accept', 'confirm', 'correct'] as const) {
      const origin = action === 'accept' ? (afterCommit ? 'PendingDraftAfter' : 'PendingDraftBefore') : 'A';
      await button(origin).click();
      if (action === 'accept') { await page.getByPlaceholder('0', { exact: true }).fill('10'); await button('🔄 Recalculate').click(); }
      if (action === 'correct') { await button('Correct status').click(); await page.getByLabel(/Correction reason/).fill('Held correction'); }
      heldAction = action; holdAfterCommit = afterCommit;
      const started = new Promise<void>(resolve => { heldStarted = resolve; });
      await button(action === 'accept' ? '✅ Accept Payout' : action === 'confirm' ? 'Confirm paid' : 'Record correction as unpaid').click(); await started;
      if (afterCommit) assert.equal(reports[origin].payout.distribution[0].paid, action === 'confirm');
      const beforeRemount = requestCount;
      await toggle();
      assert.equal(await page.locator('a[href*="addMoneyTo="]').count(), 0, `${action}: no actionable href before ACK`);
      const locked = action === 'accept' ? '✅ Accept Payout' : action === 'confirm' ? 'Confirm paid' : 'Correct status';
      assert.equal(await button(locked).isDisabled(), true, `${action}: remount keeps mutation disabled`);
      await button(origin).click();
      await page.getByRole('status').filter({ hasText: 'Saving payout change.' }).waitFor();
      assert.equal(await page.locator('a[href*="addMoneyTo="]').count(), 0, `${action}: reload during pending keeps links disabled`);
      await button('B').click(); await waitLinks(20); assert.equal(await button('Confirm paid').isDisabled(), false);
      await button(origin).click(); await toggle();
      await page.getByRole('status').filter({ hasText: 'Saving payout change.' }).waitFor();
      assert.equal(await page.locator('a[href*="addMoneyTo="]').count(), 0, `${action}: A/B/A keeps the pending barrier`);
      assert.equal(requestCount, beforeRemount, 'navigation sends no duplicate mutations');
      if (action === 'confirm') await observePaymentHrefs();
      const completed = page.waitForResponse(response => response.url().endsWith('/api/war/payouts'));
      heldAction = undefined; holdAfterCommit = false; release?.(); await completed;
      await page.getByRole('status').filter({ hasText: 'Saving payout change.' }).waitFor({ state: 'hidden' });
      await waitLinks(action === 'confirm' ? null : 10, action === 'confirm');
      if (action === 'confirm') { await assertNoRestoredLinks(); assert.equal(await button('Correct status').isDisabled(), false); }
      else assert.equal(await button('Confirm paid').isDisabled(), false);
    }
    await button('A').click(); await waitLinks(10);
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
      uncertainty = mode; heldAction = 'confirm'; holdAfterCommit = true;
      const started = new Promise<void>(resolve => { heldStarted = resolve; });
      await button('Confirm paid').click(); await started;
      assert.equal(reports.A.payout.distribution[0].paid, true, 'COMMIT precedes unknown response');
      await toggle(); await waitLinks(null); assert.equal(await button('Confirm paid').isDisabled(), true);
      heldAction = undefined; holdAfterCommit = false; release?.();
      await page.getByRole('alert').filter({ hasText: /Payment actions are disabled/ }).waitFor(); await waitLinks(null);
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
      const reloaded = page.waitForResponse(response => response.url().endsWith(`/api/war/reports/id/${draftName}`));
      await button(draftName).click(); await reloaded;
      await page.waitForFunction(() => document.querySelector('button') !== null && !document.querySelector('[role=alert]'));
      assert.equal(await page.getByPlaceholder('0', { exact: true }).inputValue(), '10', 'same-report reload preserves draft');
      uncertainty = undefined; committed = true; await button('✅ Accept Payout').click(); await waitLinks(10);
      await button('A').click(); await waitLinks(null, true);
      await button('Correct status').click(); await page.getByLabel(/Correction reason/).fill('Fixture correction');
      await button('Record correction as unpaid').click(); await waitLinks(10);
    }
    // A committed ACK can arrive while capability lookup temporarily hides the
    // report identity. Recovery must reconcile that ACK before enabling links.
    heldAction='confirm';holdAfterCommit=true;
    const outageStarted=new Promise<void>(resolve=>{heldStarted=resolve;});
    await button('Confirm paid').click();await outageStarted;
    permissionsUnavailable=true;
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('rosharan_session_changed',{detail:{reason:'permissions'}})));
    await button('Retry permissions').waitFor();
    await observePaymentHrefs();
    const outageAcknowledged=page.waitForResponse(response=>response.url().endsWith('/api/war/payouts'));
    heldAction=undefined;holdAfterCommit=false;release?.();await outageAcknowledged;
    permissionsUnavailable=false;await button('Retry permissions').click();
    await button('Correct status').waitFor();await waitLinks(null,true);
    await assertNoRestoredLinks();
    if (process.env.PAYOUT_BROWSER_SCREENSHOT) await page.screenshot({ path: process.env.PAYOUT_BROWSER_SCREENSHOT, fullPage: true });
    assert.deepEqual(errors, []);
  } finally { release?.(); await browser.close(); }
});
