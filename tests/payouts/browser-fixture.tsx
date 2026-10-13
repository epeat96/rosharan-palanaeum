// Manual/browser regression harness. Bundle with existing esbuild, then import
// through the Astro dev server. All payment mutations and Torn navigation are mocked.
import { createRoot } from 'react-dom/client';
import { PayoutPanel } from '../../src/components/war/PayoutPanel';
import { applyPayoutMutation } from '../../src/lib/payout-service';

const actor = { id: 99, name: 'Kaladin', factionId: 55523, position: 'Leader' };
const members: any[] = [1, 2].map(attackerId => ({ attackerId, member: `Member ${attackerId}`, effectiveShares: 1 }));
const meta: any = { ourFactionId: 55523 };
let report: any = { meta, attacks: { members } };
let capability = true; let status = 200; let networkFailure = false; let requests = 0; let hold = false; let release: () => void;
const originalFetch = window.fetch.bind(window);
window.fetch = async (url, init) => {
  if (String(url).includes('/api/users/me')) return new Response(JSON.stringify({ can_manage_payouts: capability }));
  if (!String(url).includes('/api/war/payouts')) return originalFetch(url, init);
  requests++;
  if (hold) await new Promise<void>(r => { release = r; });
  if (networkFailure) throw new Error('offline');
  if (status !== 200) return new Response(JSON.stringify({ error: `Rejected ${status}` }), { status });
  const payout = applyPayoutMutation(report, JSON.parse(String(init?.body)), actor, '2026-10-13T12:00:00.000Z');
  report = { ...report, payout };
  return new Response(JSON.stringify({ ok: true, payout }));
};
const container = document.createElement('main'); container.style.cssText = 'padding:24px;max-width:1100px;margin:auto';
document.body.replaceChildren(container);
container.addEventListener('click', event => { if ((event.target as HTMLElement).closest('a')) event.preventDefault(); }, true);
const root = createRoot(container);
const mount = () => root.render(<PayoutPanel key={Math.random()} members={members} meta={meta} reportName="fixture" />);
const visible = (el: Element) => Boolean((el as HTMLElement).offsetParent);
const button = (text: string) => Array.from(container.querySelectorAll('button')).find(el => visible(el) && el.textContent?.includes(text))!;
const check = (ok: unknown, message: string) => { if (!ok) throw new Error(message); };
const until = async (predicate: () => unknown) => {
  const deadline = Date.now() + 3000;
  while (!predicate()) { if (Date.now() > deadline) throw new Error('UI wait timed out'); await new Promise(resolve => setTimeout(resolve, 20)); }
};
const change = (el: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
async function run() {
  report = { meta, attacks: { members } }; status = 200; networkFailure = false; hold = false; requests = 0;
  const results: string[] = [];
  capability = false; mount(); await until(() => container.textContent?.includes('Only faction leadership'));
  check(!container.querySelector('input'), 'Member sees management controls');
  results.push('Verified member capability hides management controls');
  capability = true; mount(); await until(() => container.querySelectorAll('input').length > 1);
  const budget = container.querySelector('input')!; budget.focus(); change(budget, '11'); await until(() => budget.value === '11'); budget.blur();
  button('Recalculate').click(); await until(() => container.textContent?.includes('remainder: $1'));
  for (const code of [401, 403, 404, 409, 500]) {
    status = code; button('Accept Payout').click(); await until(() => container.querySelector('[role="alert"]')?.textContent?.includes(`Rejected ${code}`));
    check(container.querySelector('input')?.disabled === false, `Draft locked for ${code}`);
    check(container.querySelector('input')?.value === '11', `Draft lost for ${code}`);
    check(!container.querySelector('a[href*="torn.com"]'), `Payment enabled after ${code}`);
  }
  results.push('401/403/404/409/500 preserve editable draft and disable payment links');
  networkFailure = true; button('Accept Payout').click(); await until(() => container.querySelector('[role="alert"]')?.textContent?.includes('offline'));
  check(container.querySelector('input')?.value === '11', 'Network failure lost draft'); networkFailure = false; status = 200;
  results.push('Network failure preserves draft with retry');
  button('Accept Payout').click(); await until(() => container.querySelector('a[href*="torn.com"]'));
  const beforeOpen = requests; (Array.from(container.querySelectorAll('a')).find(visible) as HTMLAnchorElement).click();
  await new Promise(resolve => setTimeout(resolve, 20)); check(requests === beforeOpen, 'Open payment mutated server'); check(!report.payout.distribution[0].paid, 'Open payment marked paid');
  results.push('Blocked/cancelled Torn navigation does not mark paid or mutate');
  status = 500; button('Confirm paid').click(); await until(() => container.querySelector('[role="alert"]')?.textContent?.includes('Rejected 500'));
  check(!report.payout.distribution[0].paid, 'Rejected confirmation marked paid'); check(!button('Correct status'), 'Rejected confirmation displayed paid UI');
  results.push('Rejected confirmation retains unpaid UI with persistent error');
  status = 200; hold = true; const confirm = button('Confirm paid'); const beforeConfirm = requests; confirm.click(); confirm.click();
  await until(() => requests === beforeConfirm + 1); check(requests === beforeConfirm + 1, 'Duplicate pending confirmation'); check(!button('Correct status'), 'Pending confirmation displayed paid UI'); hold = false; release!();
  await until(() => button('Correct status')); check(report.payout.distribution[0].paidBy === 'Kaladin', 'Actor missing');
  results.push('Duplicate clicks issue one confirmation and successful persistence displays paid actor/history');
  button('Correct status').click(); await until(() => container.querySelector('#payout-correction-reason'));
  const reason = container.querySelector('#payout-correction-reason') as HTMLInputElement; change(reason, 'Transfer cancelled');
  await until(() => !button('Record correction').disabled); button('Record correction').click(); await until(() => container.querySelector('[role="status"]')?.textContent?.includes('Correction recorded'));
  check(report.payout.distribution[0].paymentHistory[1].reason === 'Transfer cancelled', 'Correction reason not persisted');
  results.push('Explicit correction retains confirmation and records reason/actor/time');
  return results;
}
(window as any).payoutFixture = { run, mount, get report() { return report; } };
mount();
