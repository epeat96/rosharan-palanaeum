import { useState, useCallback, useEffect, useRef } from 'react';
import { apiFetch } from '../../lib/api-client';
import { submitPayoutMutation, createPayoutMutationGate, loadPayoutCapability, PayoutMutationError, type PayoutChange, type PayoutOrigin } from '../../lib/payout-client';
import { isPayoutInteger } from '../../lib/payout-service';
import type { MemberAttackMetrics, ReportMeta, PayoutRow, PayoutPlan } from './types';

interface PayoutPanelProps {
  members: MemberAttackMetrics[];
  meta: ReportMeta;
  reportName: string | null;
  initialPayout?: PayoutPlan;
  reportIdentity?: string;
  payoutRequiresReload?: boolean;
  payoutPending?: boolean;
  onPayoutBegin?: (origin: PayoutOrigin) => number | undefined;
  onPayoutChange?: (change: PayoutChange) => void;
}

function FormattedNumberInput({
  value,
  onChange,
  disabled,
  className,
  placeholder,
}: {
  value: string | number;
  onChange: (val: string) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
}) {
  const [isFocused, setIsFocused] = useState(false);
  const [localValue, setLocalValue] = useState(value.toString());

  useEffect(() => {
    if (!isFocused) {
      setLocalValue(value === '' || value === 0 ? (value === 0 ? '0' : '') : Number(value).toLocaleString());
    }
  }, [value, isFocused]);

  return (
    <input
      type="text"
      inputMode="numeric"
      value={isFocused ? localValue : (value === '' || value === 0 ? (value === 0 ? '0' : '') : Number(value).toLocaleString())}
      onFocus={() => {
        setIsFocused(true);
        setLocalValue(value === 0 ? '' : value.toString());
      }}
      onBlur={() => {
        setIsFocused(false);
        onChange(localValue);
      }}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^0-9]/g, '');
        setLocalValue(raw);
        onChange(raw);
      }}
      disabled={disabled}
      className={className}
      placeholder={placeholder}
    />
  );
}

export const PayoutPanel = ({ members, meta, reportName, initialPayout, reportIdentity, payoutRequiresReload = false, payoutPending = false, onPayoutBegin, onPayoutChange }: PayoutPanelProps) => {
  const identity = reportIdentity ?? reportName ?? 'live';
  const view = useRef({ identity, generation: 0, mounted: true });
  if (view.current.identity !== identity) {
    view.current = { identity, generation: view.current.generation + 1, mounted: true };
  }
  useEffect(() => {
    view.current.mounted = true;
    return () => { view.current.mounted = false; view.current.generation += 1; };
  }, []);
  const generation = view.current.generation;
  const isCurrentView = () => view.current.mounted && view.current.identity === identity && view.current.generation === generation;
  const [localBudgetInput, setBudgetInput] = useState<string>('');
  const [localRows, setRows] = useState<PayoutRow[]>([]);
  // The parent-managed flow applies its acknowledged plan in the same render
  // that releases pending. Passive effects must never reopen old unpaid links.
  const authoritativePayout = onPayoutBegin ? initialPayout : undefined;
  const budgetInput = authoritativePayout ? String(authoritativePayout.budget) : localBudgetInput;
  const rows = authoritativePayout?.distribution ?? localRows;
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveMsg, setSaveMsg] = useState<string>('');
  const [localSaved, setIsSaved] = useState<boolean>(false);
  const isSaved = Boolean(authoritativePayout) || localSaved;
  const [saveError, setSaveError] = useState(false);
  const [pendingMember, setPendingMember] = useState<number | null>(null);
  const [correctionMember, setCorrectionMember] = useState<number | null>(null);
  const [correctionReason, setCorrectionReason] = useState('');
  const [reloadRequired, setReloadRequired] = useState(payoutRequiresReload);
  const paymentStateStale = reloadRequired || payoutRequiresReload;
  const mutationGate = useRef(createPayoutMutationGate());
  const busy = payoutPending || isSaving || pendingMember !== null;
  const [canManagePayouts, setCanManagePayouts] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const verifyCapability = useCallback(async () => {
    setPermissionStatus('loading'); setCanManagePayouts(false);
    try {
      setCanManagePayouts(await loadPayoutCapability(() => apiFetch('/api/users/me')));
      setPermissionStatus('ready');
    } catch { setPermissionStatus('error'); }
  }, []);
  useEffect(() => { void verifyCapability(); }, [verifyCapability]);

  const draftSnapshotKey = JSON.stringify([identity, meta, members
    .filter(member => member.effectiveShares > 0)
    .map(member => [member.attackerId, member.member, member.effectiveShares])]);
  const previousSnapshot = useRef<string | undefined>(undefined);
  useEffect(() => {
    // Reload may find that an uncertain acceptance never committed. Preserve
    // edits only for the same eligible snapshot and an unaccepted draft.
    const preserveDraft = !initialPayout && !isSaved && previousSnapshot.current === draftSnapshotKey;
    previousSnapshot.current = draftSnapshotKey;
    setIsSaving(false); setPendingMember(null); setSaveMsg(''); setSaveError(false);
    setCorrectionMember(null); setCorrectionReason('');
    setReloadRequired(payoutRequiresReload);
    if (initialPayout) {
      setBudgetInput(initialPayout.budget.toString());
      setRows(initialPayout.distribution);
      setIsSaved(true);
    } else if (!preserveDraft) {
      const initialRows: PayoutRow[] = members
        .filter(m => m.effectiveShares > 0)
        .map(m => ({
          memberId: m.attackerId,
          member: m.member,
          shares: m.effectiveShares,
          amount: 0,
          enabled: true,
          paid: false
        }));
      setRows(initialRows);
      setBudgetInput('');
      setIsSaved(false);
    }
    // A parent reload lock is not a new snapshot: preserve a rejected draft.
  }, [identity, initialPayout, members, draftSnapshotKey]);

  const recalculate = useCallback((newRows: PayoutRow[], budget: number) => {
    const totalShares = newRows.reduce((sum, r) => sum + (r.enabled ? r.shares : 0), 0);
    const updated = newRows.map(r => ({
      ...r,
      amount: isPayoutInteger(budget) && r.enabled && totalShares > 0 ? Math.floor(budget * (r.shares / totalShares)) : 0
    }));
    setRows(updated);
    setIsSaved(false);
  }, []);

  const handleShareChange = (memberId: number, newShares: string) => {
    const sharesNum = Math.min(Math.max(Number(newShares), 0), 2); // restrict to 0-2
    setRows(prevRows => 
      prevRows.map(r => 
        r.memberId === memberId ? { ...r, shares: isNaN(sharesNum) ? 0 : sharesNum } : r
      )
    );
    setIsSaved(false);
  };

  const handleAmountChange = (memberId: number, newAmount: string) => {
    const amountNum = Number(newAmount);
    setRows(prevRows => 
      prevRows.map(r => 
        r.memberId === memberId ? { ...r, amount: isNaN(amountNum) ? 0 : amountNum } : r
      )
    );
    setIsSaved(false);
  };

  const handleToggleEnabled = (memberId: number) => {
    setRows(prevRows => 
      prevRows.map(r => 
        r.memberId === memberId ? { ...r, enabled: !r.enabled, amount: 0 } : r
      )
    );
    setIsSaved(false);
  };

  const handleRecalculateClick = () => {
    recalculate([...rows], Number(budgetInput));
  };

  const handleResetClick = () => {
    const budget = Number(budgetInput);
    const initialRows: PayoutRow[] = members
      .filter(m => m.effectiveShares > 0)
      .map(m => ({
        memberId: m.attackerId,
        member: m.member,
        shares: m.effectiveShares,
        amount: 0,
        enabled: true,
        paid: false
      }));
    recalculate(initialRows, budget);
  };

  const sendMutation = (body: unknown) => submitPayoutMutation(
    payload => apiFetch('/api/war/payouts', { method: 'POST', body: JSON.stringify(payload) }), body,
  );

  const handleAcceptPayout = async () => {
    if (!isCurrentView() || !canManagePayouts || !reportName || isSaved || busy || paymentStateStale) return;
    await mutationGate.current.run('mutation', async () => {
      const operationId = onPayoutBegin?.({ reportIdentity: identity, reportName });
      if (onPayoutBegin && operationId === undefined) return;
      setIsSaving(true); setSaveMsg(''); setSaveError(false);
      try {
        const payout = await sendMutation({ action: 'accept', name: reportName, budget: Number(budgetInput), distribution: rows, remainder: Number(budgetInput) - rows.reduce((sum, r) => sum + r.amount, 0) });
        onPayoutChange?.({ reportIdentity: identity, reportName, operationId, payout, requiresReload: false });
        if (!isCurrentView()) return;
        setRows(payout.distribution); setBudgetInput(String(payout.budget));
        setSaveMsg('Payout saved. The accepted plan is frozen.'); setIsSaved(true);
      } catch (error) {
        const requiresReload = error instanceof PayoutMutationError && error.requiresReload;
        onPayoutChange?.({ reportIdentity: identity, reportName, operationId, requiresReload });
        if (!isCurrentView()) return;
        if (requiresReload) setReloadRequired(true);
        setSaveMsg(`${error instanceof Error ? error.message : 'Save failed.'} Your draft is preserved. ${requiresReload ? 'Reload the saved report before continuing.' : 'Retry Accept Payout.'}`);
        setSaveError(true); setIsSaved(false);
      } finally { if (isCurrentView()) setIsSaving(false); }
    });
  };

  const buildPaymentUrl = (memberId: number, amount: number) =>
    `https://www.torn.com/factions.php?step=your&type=1#/tab=controls&addMoneyTo=${memberId}&money=${amount}`;

  const handlePaymentStatus = async (row: PayoutRow, action: 'confirm' | 'correct') => {
    if (!isCurrentView() || !canManagePayouts || !isSaved || !reportName || busy || paymentStateStale) return;
    await mutationGate.current.run('mutation', async () => {
      const operationId = onPayoutBegin?.({ reportIdentity: identity, reportName });
      if (onPayoutBegin && operationId === undefined) return;
      setPendingMember(row.memberId); setSaveMsg(''); setSaveError(false);
      try {
        const payout = await sendMutation({ action, name: reportName, memberId: row.memberId, expectedRevision: row.paymentRevision ?? 0, ...(action === 'correct' ? { reason: correctionReason } : {}) });
        onPayoutChange?.({ reportIdentity: identity, reportName, operationId, payout, requiresReload: false });
        if (!isCurrentView()) return;
        setRows(payout.distribution);
        setSaveMsg(action === 'confirm' ? 'Payment confirmed.' : 'Correction recorded. Member is unpaid.');
        setCorrectionMember(null); setCorrectionReason('');
      } catch (error) {
        const requiresReload = error instanceof PayoutMutationError && error.requiresReload;
        onPayoutChange?.({ reportIdentity: identity, reportName, operationId, requiresReload });
        if (!isCurrentView()) return;
        if (requiresReload) setReloadRequired(true);
        setSaveMsg(`${error instanceof Error ? error.message : 'Payment status save failed.'} ${requiresReload ? 'The server may have recorded this change. Reload the saved report before continuing.' : 'Payment status was not changed here. Retry or reload the report.'}`);
        setSaveError(true);
      } finally { if (isCurrentView()) setPendingMember(null); }
    });
  };

  const paymentActions = (row: PayoutRow) => {
    const canPay = isSaved && row.enabled && row.amount > 0 && !busy && !paymentStateStale;
    return (
      <div className="flex flex-wrap items-center justify-center gap-2">
        {!row.paid ? <>
          <a href={canPay ? buildPaymentUrl(row.memberId, row.amount) : undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!canPay} className={`btn btn-xs btn-primary ${!canPay ? 'pointer-events-none opacity-50' : ''}`}>Open payment</a>
          <button className="btn btn-xs btn-success" disabled={!canPay} onClick={() => handlePaymentStatus(row, 'confirm')}>{pendingMember === row.memberId ? 'Saving…' : 'Confirm paid'}</button>
        </> : <>
          <span className="text-success text-xs">✅ Paid</span>
          <button className="btn btn-xs btn-ghost" disabled={!canPay} onClick={() => { setCorrectionMember(row.memberId); setCorrectionReason(''); }}>Correct status</button>
        </>}
        {Boolean(row.paidAt || row.paymentHistory?.length) && <details className="w-full text-left text-xs">
          <summary className="cursor-pointer">Payment history</summary>
          {row.paidAt && <p>Confirmed by {row.paidBy} at {row.paidAt}</p>}
          {row.paymentHistory?.map((event, index) => <p key={index}>{event.action === 'confirm' ? 'Confirmed' : 'Corrected'} by {event.actor} at {event.at}{event.reason ? `: ${event.reason}` : ''}</p>)}
        </details>}
      </div>
    );
  };

  const totalShares = rows.reduce((sum, r) => sum + (r.enabled ? r.shares : 0), 0);
  const totalAmount = rows.reduce((sum, r) => sum + r.amount, 0);
  const budget = Number(budgetInput);
  const remainder = budget - totalAmount;
  const validBudget = budgetInput !== '' && isPayoutInteger(budget) && isPayoutInteger(totalAmount) && isPayoutInteger(remainder);

  if (!canManagePayouts) return (
    <div className="mt-6">
      <h3 className="font-['Cinzel',serif] text-primary mb-4">💰 Payout Distribution</h3>
      <p className="text-sm text-base-content/70">{permissionStatus === 'loading' ? 'Checking payout permissions…' : permissionStatus === 'error' ? 'Payout permissions could not be verified.' : 'Only faction leadership can manage payouts.'}</p>
      {permissionStatus === 'error' && <button className="btn btn-sm btn-ghost" onClick={verifyCapability}>Retry permissions</button>}
      {initialPayout && <>
        <p className="my-3">Budget: ${budget.toLocaleString()} · Allocated: ${totalAmount.toLocaleString()} · Unallocated: ${remainder.toLocaleString()}</p>
        <ul className="space-y-2">{rows.map(row => <li key={row.memberId} className="card bg-base-300 p-3 text-sm">
          <span>{row.member}: ${row.amount.toLocaleString()} · {row.paid ? `Paid by ${row.paidBy || 'Unknown'}${row.paidAt ? ` at ${row.paidAt}` : ''}` : 'Unpaid'}</span>
          {row.paymentHistory?.map((event, index) => <p key={index}>{event.action} by {event.actor} at {event.at}{event.reason ? `: ${event.reason}` : ''}</p>)}
        </li>)}</ul>
      </>}
    </div>
  );

  return (
    <div className="mt-6">
      <h3 className="font-['Cinzel',serif] text-sm md:text-base tracking-wider uppercase text-primary mb-4">
        💰 Payout Distribution
      </h3>

      {/* Total Budget row */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <label className="font-bold font-['Cinzel',serif] text-sm">Total Budget ($):</label>
        <FormattedNumberInput 
          value={budgetInput}
          onChange={(val) => {
            setBudgetInput(val);
            setIsSaved(false);
          }}
          disabled={isSaved || busy}
          className="input input-bordered input-sm w-40 text-right" 
          placeholder="0"
        />
      </div>

      <p className="mb-4 text-sm text-base-content/70">Unallocated remainder: ${Number.isFinite(remainder) ? remainder.toLocaleString() : 'invalid'}. Recalculate rounds each share down; the remainder stays in the faction. Opening Torn does not confirm payment.</p>
      {payoutPending && !paymentStateStale && <p role="status" className="text-sm mb-4">Saving payout change. Payment actions are disabled until the outcome is verified.</p>}
      {paymentStateStale && <p role="alert" className="text-sm text-error mb-4">Payment state changed or could not be verified. Payment actions are disabled until you reload the saved report.</p>}
      {correctionMember !== null && <div className="card bg-base-200 p-4 mb-4 gap-2">
        <label htmlFor="payout-correction-reason">Correction reason for {rows.find(row => row.memberId === correctionMember)?.member}</label>
        <input id="payout-correction-reason" className="input input-bordered" value={correctionReason} maxLength={500} disabled={busy} onChange={event => setCorrectionReason(event.target.value)} />
        <div className="flex gap-2">
          <button className="btn btn-sm btn-error" disabled={busy || paymentStateStale || !correctionReason.trim()} onClick={() => { const row = rows.find(row => row.memberId === correctionMember); if (row) handlePaymentStatus(row, 'correct'); }}>Record correction as unpaid</button>
          <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setCorrectionMember(null)}>Cancel</button>
        </div>
      </div>}
      {/* Desktop view */}
      <div className="hidden md:block overflow-x-auto card bg-base-300 border border-base-content/10 shadow-md">
        <table className="table table-sm table-zebra w-full">
          <thead>
            <tr>
              <th className="w-8"></th>
              <th className="font-['Cinzel',serif] text-xs tracking-wider uppercase text-primary">Member</th>
              <th className="font-['Cinzel',serif] text-xs tracking-wider uppercase text-primary text-right">Earned Shares</th>
              <th className="font-['Cinzel',serif] text-xs tracking-wider uppercase text-primary text-right">Amount ($)</th>
              <th className="font-['Cinzel',serif] text-xs tracking-wider uppercase text-primary text-center">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.memberId} className={!row.enabled ? 'opacity-50' : ''}>
                <td className="w-8">
                  <input 
                    type="checkbox" 
                    checked={row.enabled} 
                    onChange={() => handleToggleEnabled(row.memberId)} 
                    disabled={isSaved || busy}
                    className="checkbox checkbox-primary checkbox-sm cursor-pointer"
                  />
                </td>
                <td className={!row.enabled ? 'line-through text-base-content/40' : 'font-medium'}>
                  {row.member} {row.paid && <span className="ml-2 text-success text-xs font-normal">(Paid by {row.paidBy || 'Unknown'})</span>}
                </td>
                <td className="text-right">
                  <input 
                    type="number" 
                    step="0.25"
                    min="0"
                    max="2"
                    value={row.shares} 
                    onChange={(e) => handleShareChange(row.memberId, e.target.value)} 
                    disabled={!row.enabled || isSaved || busy}
                    className="input input-bordered input-sm w-20 text-right" 
                  />
                </td>
                <td className="text-right">
                  <FormattedNumberInput
                    value={row.amount}
                    onChange={(val) => handleAmountChange(row.memberId, val)}
                    disabled={!row.enabled || isSaved || busy}
                    className="input input-bordered input-sm w-28 text-right"
                  />
                </td>
                <td className="text-center">
                  {paymentActions(row)}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="text-center py-4 text-base-content/60 italic">
                  No members eligible for payout.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="font-['Cinzel',serif] font-bold text-sm border-t-2 border-base-content/10">
              <td></td>
              <td>Totals</td>
              <td className="text-right">{totalShares.toFixed(2)}</td>
              <td className="text-right">${totalAmount.toLocaleString()}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Mobile view */}
      <div className="md:hidden flex flex-col gap-3">
        {/* Totals Summary Block */}
        <div className="card bg-base-200 border border-base-content/10 p-3 flex flex-row justify-between items-center text-sm font-['Cinzel',serif]">
          <span className="font-bold text-primary">Totals:</span>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <span>Shares: {totalShares.toFixed(2)}</span>
            <span>Amount: ${totalAmount.toLocaleString()}</span>
          </div>
        </div>

        {rows.map(row => (
          <div key={row.memberId} className={`card bg-base-300 border border-base-content/10 p-4 shadow-sm ${!row.enabled ? 'opacity-50' : ''}`}>
            {/* Row header: Checkbox + Member name + Paid status */}
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-base-content/10">
              <label className="flex items-center gap-2 cursor-pointer min-w-0">
                <input 
                  type="checkbox" 
                  checked={row.enabled} 
                  onChange={() => handleToggleEnabled(row.memberId)} 
                  disabled={isSaved || busy}
                  className="checkbox checkbox-primary checkbox-sm cursor-pointer"
                />
                <span className={`font-['Cinzel',serif] font-bold text-sm truncate ${!row.enabled ? 'line-through text-base-content/40' : 'text-primary'}`}>
                  {row.member}
                </span>
              </label>
              {row.paid && (
                <span className="badge badge-sm badge-success text-[10px] shrink-0">
                  Paid {row.paidBy ? `by ${row.paidBy}` : ''}
                </span>
              )}
            </div>

            {/* Inputs: Shares and Amount with labels */}
            <div className="grid grid-cols-2 gap-3 my-3 text-xs">
              <div className="flex flex-col gap-1">
                <label className="text-base-content/70 font-medium">Earned Shares:</label>
                <input 
                  type="number" 
                  step="0.25"
                  min="0"
                  max="2"
                  value={row.shares} 
                  onChange={(e) => handleShareChange(row.memberId, e.target.value)} 
                  disabled={!row.enabled || isSaved || busy}
                  className="input input-bordered input-sm w-full text-right" 
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-base-content/70 font-medium">Amount ($):</label>
                <FormattedNumberInput
                  value={row.amount}
                  onChange={(val) => handleAmountChange(row.memberId, val)}
                  disabled={!row.enabled || isSaved || busy}
                  className="input input-bordered input-sm w-full text-right"
                />
              </div>
            </div>

            {/* Pay button */}
            <div className="pt-2 border-t border-base-content/10">
              {paymentActions(row)}
            </div>
          </div>
        ))}

        {rows.length === 0 && (
          <div className="text-center py-4 text-base-content/60 italic text-xs">
            No members eligible for payout.
          </div>
        )}
      </div>

      {/* Action buttons */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        {!isSaved && (
          <>
            <button className="btn btn-primary btn-sm" disabled={busy || !isPayoutInteger(budget)} onClick={handleRecalculateClick}>
              🔄 Recalculate
            </button>
            <button className="btn btn-error btn-sm" disabled={busy || !isPayoutInteger(budget)} onClick={handleResetClick}>
              ⏪ Reset
            </button>
          </>
        )}
        <button 
          className="btn btn-primary btn-sm" 
          onClick={handleAcceptPayout} 
          disabled={!reportName || busy || isSaved || !validBudget || paymentStateStale}
        >
          {isSaving ? <span className="loading loading-spinner loading-xs"></span> : isSaved ? '✅ Saved' : saveError ? 'Retry Accept Payout' : '✅ Accept Payout'}
        </button>
        {!reportName && (
          <span className="text-error text-xs">Cannot save payout unless the current report is saved.</span>
        )}
        {saveMsg && (
          <div role={saveError ? "alert" : "status"} className={`text-xs ${saveError ? "text-error" : "text-base-content/80"}`}>{saveMsg}{saveError && <button className="btn btn-xs btn-ghost ml-2" disabled={busy} onClick={() => window.location.reload()}>Reload report</button>}</div>
        )}
      </div>
    </div>
  );
};
