import type { PayoutFinancialBreakdown as FinancialBreakdown } from '../../lib/payout-calculation';

export const payoutCashText = (cash: number) => `$${cash.toLocaleString('en-US')}`;
const rateText = (rate: string | null) => {
  if (rate === null) return 'No enabled shares';
  const [whole, fraction] = rate.split('.');
  return `$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction}`;
};

/** Render the frozen values as saved; never recalculate historical plans. */
export function PayoutFinancialBreakdown({ breakdown }: { breakdown: FinancialBreakdown }) {
  const baseLabel = breakdown.factionBaseUsed === 'after-ra' ? 'after RA (automatic fallback)'
    : breakdown.factionBaseUsed === 'gross' ? 'gross sales' : 'after expenses';
  const line = (label: string, value: string, emphasized = false) => <div className={`flex min-w-0 flex-wrap justify-between gap-x-4 gap-y-1 ${emphasized ? 'font-semibold text-primary' : ''}`}>
    <dt>{label}</dt><dd className="break-all tabular-nums">{value}</dd>
  </div>;
  return <div className="theme-panel-raised mb-4 p-3 text-sm">
    <h4 className="mb-2 font-bold">Financial breakdown</h4>
    <dl className="space-y-2">
      {line('Gross cache-sale cash', payoutCashText(breakdown.grossCash))}
      {line('War expenses and reimbursements', payoutCashText(breakdown.expensesCash))}
      {line('After expenses', payoutCashText(breakdown.afterExpensesCash))}
      {line(`RA deduction (${breakdown.raBasisPoints / 100}% of ${payoutCashText(breakdown.raBaseCash)})`, payoutCashText(breakdown.raCutCash))}
      {line('After RA', payoutCashText(breakdown.afterRaCash))}
      {line(`Faction deduction (${breakdown.factionBasisPoints / 100}% of ${payoutCashText(breakdown.factionBaseCash)} ${baseLabel})`, payoutCashText(breakdown.factionCutCash))}
      {line('Member cash budget (includes bonuses)', payoutCashText(breakdown.budgetCash))}
      {line('Total bonuses', payoutCashText(breakdown.totalBonusCash))}
      {line('Pool distributed by shares', payoutCashText(breakdown.sharePoolCash), true)}
      {line('Enabled shares', breakdown.totalShares)}
      {line('Per-share value (rounded down to cents)', rateText(breakdown.perShareCash))}
      {line('Total member payouts', payoutCashText(breakdown.totalDistributedCash), true)}
      {line('Unallocated remainder', payoutCashText(breakdown.remainderCash))}
      {line('Automatic rounding remainder before base overrides', payoutCashText(breakdown.roundingRemainderCash))}
    </dl>
    <p className="mt-3 text-xs theme-text-muted">Expenses, RA, faction deduction, bonuses, then share payouts. Percentage deductions and each share allocation round down to whole dollars. Any unallocated cash stays in the faction; manual base overrides can change that remainder.</p>
  </div>;
}
