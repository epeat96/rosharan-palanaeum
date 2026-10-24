import { useState, useCallback, useEffect, useRef, useId } from 'react';
import { apiFetch } from '../../lib/api-client';
import { submitPayoutMutation, createPayoutMutationGate, loadPayoutCapability, PayoutMutationError, type PayoutChange, type PayoutOrigin } from '../../lib/payout-client';
import { calculateFinancialPayout, type PayoutFinancialBreakdown as FinancialBreakdown } from '../../lib/payout-calculation';
import { financialAcceptanceInput, parseCashInput, parsePercentInput } from '../../lib/payout-financial-input';
import { PayoutFinancialFields, PayoutBonusField, type FinancialFieldValues } from './PayoutFinancialFields';
import { PayoutFinancialBreakdown, payoutCashText } from './PayoutFinancialBreakdown';
import { PayoutNumberInput } from './PayoutNumberInput';
import { Icon } from '../ui/Icon';
import type { ExpectedPayoutReport } from '../../lib/payout-store';
import type { MemberAttackMetrics, ReportMeta, PayoutRow, PayoutPlan } from './types';

interface PayoutPanelProps {
  canManage?: boolean;
  permissionsPending?: boolean;
  readOnly?: boolean;
  members: MemberAttackMetrics[];
  meta: ReportMeta;
  reportName: string | null;
  initialPayout?: PayoutPlan;
  reportIdentity?: string;
  savedReport?: ExpectedPayoutReport;
  payoutRequiresReload?: boolean;
  payoutPending?: boolean;
  onPayoutBegin?: (origin: PayoutOrigin) => number | undefined;
  onPayoutChange?: (change: PayoutChange) => void;
}

function invalidCashDraft(value: string | undefined): boolean {
  if (value === undefined) return false;
  try { parseCashInput(value); return false; } catch { return true; }
}

function CashDraftInput({
  value,
  onChange,
  disabled,
  className,
  placeholder,
  id,
  label,
  describedBy,
  invalid,
}: {
  value: string | number;
  onChange: (val: string) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  id?: string;
  label?: string;
  describedBy?: string;
  invalid?: boolean;
}) {
  return <PayoutNumberInput id={id} aria-label={label} aria-describedby={describedBy}
    aria-invalid={invalid || undefined} value={value}
    onChange={onChange} disabled={disabled} className={className} placeholder={placeholder} />;
}

export const PayoutPanel = ({ canManage, permissionsPending = false, readOnly = false, members, meta, reportName, initialPayout, reportIdentity, savedReport, payoutRequiresReload = false, payoutPending = false, onPayoutBegin, onPayoutChange }: PayoutPanelProps) => {
  const panelId = useId();
  const helpId = `${panelId}-help`;
  const statusId = `${panelId}-status`;
  const allowed = useRef(false);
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
  const sourceRows = authoritativePayout?.distribution ?? localRows;
  const [financialFields, setFinancialFields] = useState<FinancialFieldValues>({ gross: '', raPercent: '0', factionPercent: '0', expenses: '0' });
  const [bonusDrafts, setBonusDrafts] = useState<Record<number, { enabled: boolean; cash: string }>>({});
  const [baseOverrides, setBaseOverrides] = useState<Record<number, string>>({});
  const [localFinancial, setLocalFinancial] = useState<FinancialBreakdown | undefined>(initialPayout?.financial);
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
  const busy = permissionsPending || payoutPending || isSaving || pendingMember !== null;
  const [canManagePayouts, setCanManagePayouts] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const capabilityAttempt = useRef(0);
  allowed.current = !readOnly && (canManage ?? canManagePayouts);
  const lastEditorAllowed = useRef(false);
  if (!permissionsPending) lastEditorAllowed.current = allowed.current;
  const showEditor = allowed.current || (permissionsPending && lastEditorAllowed.current && !readOnly);
  const verifyCapability = useCallback(async () => {
    const attempt = ++capabilityAttempt.current;
    if (canManage !== undefined || readOnly) { setPermissionStatus('ready'); return; }
    setPermissionStatus('loading'); setCanManagePayouts(false);
    try {
      const permitted = await loadPayoutCapability(() => apiFetch('/api/users/me'));
      if (!view.current.mounted || attempt !== capabilityAttempt.current) return;
      setCanManagePayouts(permitted);
      setPermissionStatus('ready');
    } catch { if (view.current.mounted && attempt === capabilityAttempt.current) setPermissionStatus('error'); }
  }, [canManage, readOnly]);
  useEffect(() => { void verifyCapability(); }, [verifyCapability]);

  const draftSnapshotKey = JSON.stringify([identity, meta, members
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
      setLocalFinancial(initialPayout.financial);
      if (initialPayout.financial) setFinancialFields({ gross: String(initialPayout.financial.grossCash), expenses: String(initialPayout.financial.expensesCash), raPercent: String(initialPayout.financial.raBasisPoints / 100), factionPercent: String(initialPayout.financial.factionBasisPoints / 100) });
      setRows(initialPayout.distribution);
      setIsSaved(true);
    } else if (!preserveDraft) {
      const initialRows: PayoutRow[] = members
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
      setLocalFinancial(undefined); setFinancialFields({ gross: '', raPercent: '0', factionPercent: '0', expenses: '0' });
      setBonusDrafts({}); setBaseOverrides({});
      setIsSaved(false);
    }
    // A parent reload lock is not a new snapshot: preserve a rejected draft.
  }, [identity, initialPayout, members, draftSnapshotKey]);

  let preview: FinancialBreakdown | undefined;
  let financialError = '';
  if (!isSaved) {
    try {
      preview = calculateFinancialPayout(meta.ourFactionId, members, {
        version: 1, grossCash: parseCashInput(financialFields.gross), expensesCash: parseCashInput(financialFields.expenses),
        raBasisPoints: meta.ourFactionId === 55523 ? 0 : parsePercentInput(financialFields.raPercent), factionBasisPoints: parsePercentInput(financialFields.factionPercent),
      }, sourceRows.map(row => {
        const receivesBonus = row.enabled && (bonusDrafts[row.memberId]?.enabled ?? false);
        return { memberId: row.memberId, shares: row.shares, enabled: row.enabled, receivesBonus,
          bonusCash: receivesBonus ? parseCashInput(bonusDrafts[row.memberId]?.cash ?? '0') : 0,
          ...(row.enabled && baseOverrides[row.memberId] !== undefined ? { baseAmountOverrideCash: parseCashInput(baseOverrides[row.memberId]) } : {}),
        };
      }), 'after-expenses');
    } catch (error) { financialError = error instanceof Error ? error.message : 'Invalid payout finances.'; }
  }
  const financial = isSaved ? (initialPayout?.financial ?? localFinancial) : preview;
  const rows: PayoutRow[] = !isSaved && preview ? preview.distribution.map((row, index) => ({ ...sourceRows[index], ...row })) : sourceRows;

  const handleShareChange = (memberId: number, newShares: string) => {
    const sharesNum = Number(newShares);
    setRows(prevRows => 
      prevRows.map(r => 
        r.memberId === memberId ? { ...r, shares: isNaN(sharesNum) ? 0 : sharesNum } : r
      )
    );
    setIsSaved(false);
  };

  const handleAmountChange = (memberId: number, newAmount: string) => {
    setBaseOverrides(previous => ({ ...previous, [memberId]: newAmount }));
    setIsSaved(false);
  };

  const handleToggleEnabled = (memberId: number) => {
    setBonusDrafts(previous => ({ ...previous, [memberId]: { enabled: false, cash: '0' } }));
    setBaseOverrides(previous => { const next = { ...previous }; delete next[memberId]; return next; });
    setRows(prevRows => 
      prevRows.map(r => 
        r.memberId === memberId ? { ...r, enabled: !r.enabled, amount: 0 } : r
      )
    );
    setIsSaved(false);
  };

  const handleRecalculateClick = () => { setBaseOverrides({}); setIsSaved(false); };
  const handleResetClick = () => {
    setRows(members.map(member => ({ memberId: member.attackerId, member: member.member, shares: member.effectiveShares, amount: 0, enabled: true, paid: false })));
    setBonusDrafts({}); setBaseOverrides({}); setIsSaved(false);
  };

  const sendMutation = (body: unknown) => submitPayoutMutation(
    payload => apiFetch('/api/war/payouts', { method: 'POST', body: JSON.stringify(payload) }), body,
  );

  const handleAcceptPayout = async () => {
    if (!isCurrentView() || !allowed.current || !reportName || !savedReport || isSaved || busy || paymentStateStale || !preview) return;
    await mutationGate.current.run('mutation', async () => {
      const operationId = onPayoutBegin?.({ reportIdentity: identity, reportName });
      if (onPayoutBegin && operationId === undefined) return;
      setIsSaving(true); setSaveMsg(''); setSaveError(false);
      try {
        const payout = await sendMutation({ action: 'accept', name: reportName, ...savedReport, ...financialAcceptanceInput(preview!) });
        onPayoutChange?.({ reportIdentity: identity, reportName, operationId, payout, requiresReload: false });
        if (!isCurrentView()) return;
        setRows(payout.distribution); setBudgetInput(String(payout.budget)); setLocalFinancial(payout.financial);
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
    if (!isCurrentView() || !allowed.current || !isSaved || !reportName || busy || paymentStateStale) return;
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
    const confirmationInHistory = row.paymentHistory?.some(event =>
      event.action === 'confirm' && event.at === row.paidAt &&
      (row.paidById !== undefined ? event.actorId === row.paidById : event.actor === row.paidBy),
    );
    return (
      <div className="flex flex-wrap items-center justify-center gap-2">
        {!row.paid ? <>
          <a href={canPay ? buildPaymentUrl(row.memberId, row.amount) : undefined} target="_blank" rel="noopener noreferrer" aria-label={`Open payment for ${row.member} in Torn (new tab)`} aria-disabled={!canPay} className={`btn btn-xs btn-primary ${!canPay ? 'pointer-events-none opacity-50' : ''}`}>Open payment</a>
          <button aria-label={`Confirm paid for ${row.member}`} className="btn btn-xs btn-success" disabled={!canPay} onClick={() => handlePaymentStatus(row, 'confirm')}>{pendingMember === row.memberId ? 'Saving…' : 'Confirm paid'}</button>
        </> : <>
          <span className="text-success text-xs"><Icon name="check" /> Paid</span>
          <button aria-label={`Correct status for ${row.member}`} className="btn btn-xs btn-ghost" disabled={!canPay} onClick={() => { setCorrectionMember(row.memberId); setCorrectionReason(''); }}>Correct status</button>
        </>}
        {Boolean(row.paidAt || row.paymentHistory?.length) && <details className="w-full text-left text-xs">
          <summary className="cursor-pointer">Payment history</summary>
          {row.paidAt && !confirmationInHistory && <p>Confirmed by {row.paidBy} at {row.paidAt}</p>}
          {row.paymentHistory?.map((event, index) => <p key={index}>{event.action === 'confirm' ? 'Confirmed' : 'Corrected'} by {event.actor} at {event.at}{event.reason ? `: ${event.reason}` : ''}</p>)}
        </details>}
      </div>
    );
  };

  const totalShares = rows.reduce((sum, r) => sum + (r.enabled ? r.shares : 0), 0);
  const totalAmount = rows.reduce((sum, r) => sum + r.amount, 0);
  const budget = financial?.budgetCash ?? Number(budgetInput);
  const remainder = budget - totalAmount;
  const validBudget = Boolean(preview) && !financialError;

  const memberBonusField = (row: PayoutRow, layout: string) => {
    if (isSaved && !financial) return null;
    const draft = bonusDrafts[row.memberId] ?? { enabled: false, cash: '0' };
    return <PayoutBonusField idPrefix={`${panelId}-${layout}-${row.memberId}`} member={row.member} reserveSpace={layout === 'desktop'}
        receivesBonus={isSaved ? (row.receivesBonus ?? false) : draft.enabled}
        bonusInput={isSaved ? String(row.bonusCash ?? 0) : draft.cash} disabled={isSaved || busy || !row.enabled}
        onToggle={() => setBonusDrafts(previous => ({ ...previous, [row.memberId]: { enabled: !draft.enabled, cash: '0' } }))}
        onChange={cash => setBonusDrafts(previous => ({ ...previous, [row.memberId]: { ...draft, cash } }))} />;
  };
  const memberFinancialFields = (row: PayoutRow, layout: string) => {
    if (isSaved && !financial) return null;
    return <div className="mt-2 min-w-0 space-y-2 text-left">
      {memberBonusField(row, layout)}
      <p className="text-xs theme-text-muted">Base: {payoutCashText(row.baseAmountCash ?? 0)} · Bonus: {payoutCashText(row.bonusCash ?? 0)} · Total: {payoutCashText(row.amount)}</p>
    </div>;
  };

  const savedAllocated = initialPayout?.distribution.reduce((sum, row) => sum + row.amount, 0) ?? 0;
  if (!showEditor) return (
    <div className="theme-panel archive-payout-panel p-4 mt-6 theme-data" aria-busy={permissionsPending || undefined}>
      <h3 className="font-['Cinzel',serif] text-primary mb-4"><Icon name="coins" /> Payout Distribution</h3>
      <p role="status" className="text-sm theme-text-muted">{readOnly ? 'Legacy report: read-only for all ranks.' : canManage === false ? 'Saved payout outcomes · read-only.' : permissionStatus === 'loading' ? 'Checking payout permissions…' : permissionStatus === 'error' ? 'Payout permissions could not be verified.' : 'Commander rank or above required to manage payouts.'}</p>
      {permissionStatus === 'error' && <button className="btn btn-sm btn-ghost" onClick={verifyCapability}>Retry permissions</button>}
      {initialPayout && <>
        {initialPayout.financial && <PayoutFinancialBreakdown breakdown={initialPayout.financial} />}
        <p className="my-3">Budget: ${initialPayout.budget.toLocaleString()} · Allocated: ${savedAllocated.toLocaleString()} · Unallocated: ${(initialPayout.remainder ?? initialPayout.budget - savedAllocated).toLocaleString()}</p>
        <ul className="space-y-2">{initialPayout.distribution.map(row => <li key={row.memberId} className="theme-panel-raised p-3 text-sm">
          <span>{row.member}: ${row.amount.toLocaleString()} · {!row.enabled ? 'Excluded' : row.paid ? `Paid by ${row.paidBy || 'Unknown'}${row.paidAt ? ` at ${row.paidAt}` : ''}` : 'Unpaid'}</span>
          {initialPayout.financial && <p>Base: {payoutCashText(row.baseAmountCash ?? 0)} · Bonus: {payoutCashText(row.bonusCash ?? 0)} · Total: {payoutCashText(row.amount)}</p>}
          {row.paymentHistory?.map((event, index) => <p key={index}>{event.action} by {event.actor} at {event.at}{event.reason ? `: ${event.reason}` : ''}</p>)}
        </li>)}</ul>
      </>}
    </div>
  );

  return (
    <div className="theme-panel archive-payout-panel p-4 mt-6 theme-data" aria-busy={permissionsPending || undefined}>
      <h3 className="font-['Cinzel',serif] text-sm md:text-base tracking-wider uppercase text-primary mb-4">
        <Icon name="coins" /> Payout Distribution
      </h3>

      {!isSaved || financial ? <PayoutFinancialFields idPrefix={panelId} values={financialFields} onChange={setFinancialFields}
        factionId={meta.ourFactionId} disabled={isSaved || busy} describedBy={`${helpId} ${statusId}`} />
        : <div className="mb-4"><label htmlFor={`${panelId}-budget`}>Total Budget ($):</label><CashDraftInput id={`${panelId}-budget`} value={budget} onChange={() => {}} disabled placeholder="0" className="input input-bordered input-sm ml-3 w-40 text-right" /><p className="mt-2 text-xs theme-text-muted">Historical financial inputs were not recorded.</p></div>}
      {financial && <PayoutFinancialBreakdown breakdown={financial} />}
      {!isSaved && financialError && <p role="alert" className="theme-status mb-4 text-error">{financialError}</p>}

      <p id={helpId} className="mb-4 text-sm theme-text-muted">Use whole dollar amounts from 0 to 9,007,199,254,740,991. Unallocated remainder: ${Number.isFinite(remainder) ? remainder.toLocaleString() : 'invalid'}. Recalculate removes manual base overrides. Base amounts exclude bonuses; final totals add bonuses once. The remainder stays in the faction. Opening Torn does not confirm payment.</p>
      {payoutPending && !paymentStateStale && <p role="status" className="theme-status mb-4">Saving payout change. Payment actions are disabled until the outcome is verified.</p>}
      {paymentStateStale && <p role="alert" className="theme-status text-error mb-4">Payment state changed or could not be verified. Payment actions are disabled until you reload the saved report.</p>}
      {correctionMember !== null && <div className="theme-panel-raised flex flex-col p-4 mb-4 gap-2">
        <label htmlFor="payout-correction-reason">Correction reason for {rows.find(row => row.memberId === correctionMember)?.member}</label>
        <input id="payout-correction-reason" aria-describedby={`${helpId} ${statusId}`} className="input input-bordered" value={correctionReason} maxLength={500} disabled={busy} onChange={event => setCorrectionReason(event.target.value)} />
        <div className="theme-actions">
          <button className="btn btn-sm btn-error" disabled={busy || paymentStateStale || !correctionReason.trim()} onClick={() => { const row = rows.find(row => row.memberId === correctionMember); if (row) handlePaymentStatus(row, 'correct'); }}>Record correction as unpaid</button>
          <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setCorrectionMember(null)}>Cancel</button>
        </div>
      </div>}
      {/* Desktop view */}
      <div className="hidden md:block overflow-x-auto theme-panel-raised">
        <table className="payout-table table table-sm table-zebra w-full">
          <caption className="sr-only">Payout distribution. Shares and amounts are editable until acceptance.</caption>
          <colgroup><col className="payout-include-column" /><col className="payout-member-column" /><col className="payout-shares-column" /><col /><col className="payout-actions-column" /></colgroup>
          <thead>
            <tr>
              <th scope="col" className="w-8"><span className="sr-only">Include member</span></th>
              <th className="font-['Cinzel',serif] text-xs tracking-wider uppercase text-primary">Member</th>
              <th className="font-['Cinzel',serif] text-xs tracking-wider uppercase text-primary text-right">Earned Shares</th>
              <th className="font-['Cinzel',serif] text-xs tracking-wider uppercase text-primary text-right">Base, bonus and total ($)</th>
              <th className="font-['Cinzel',serif] text-xs tracking-wider uppercase text-primary text-center">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.memberId} className={!row.enabled ? 'opacity-50' : ''}>
                <td className="w-8">
                  <label className="payout-include">
                  <input 
                    type="checkbox"
                    aria-label={`Include ${row.member} in payout`}
                    checked={row.enabled} 
                    onChange={() => handleToggleEnabled(row.memberId)} 
                    disabled={isSaved || busy}
                    className="checkbox checkbox-primary checkbox-sm cursor-pointer"
                  />
                  <span className="sr-only">Include {row.member} in payout</span>
                  </label>
                </td>
                <td className={!row.enabled ? 'line-through text-base-content/40' : 'font-medium'}>
                  {row.member} {row.paid && <span className="ml-2 text-success text-xs font-normal">(Paid by {row.paidBy || 'Unknown'})</span>}
                </td>
                <td className="text-right">
                  <input 
                    type="number"
                    aria-label={`Earned shares for ${row.member}`}
                    aria-describedby={`${helpId} ${statusId}`}
                    step="0.25"
                    min="0"
                    max="2"
                    value={row.shares} 
                    onChange={(e) => handleShareChange(row.memberId, e.target.value)} 
                    disabled={!row.enabled || isSaved || busy}
                    className="input input-bordered input-sm w-20 text-right" 
                  />
                </td>
                <td>
                  <div className="payout-money-grid">
                  <label className="payout-base-field" htmlFor={`${panelId}-desktop-amount-${row.memberId}`}>
                  <span>Base pay ($)</span>
                  <CashDraftInput
                    id={`${panelId}-desktop-amount-${row.memberId}`}
                    label={`Amount ($) for ${row.member}`}
                    describedBy={`${helpId} ${statusId}`}
                    invalid={!isSaved && invalidCashDraft(baseOverrides[row.memberId])}
                    value={isSaved ? (row.baseAmountCash ?? row.amount) : (baseOverrides[row.memberId] ?? String(row.baseAmountCash ?? 0))}
                    onChange={(val) => handleAmountChange(row.memberId, val)}
                    disabled={!row.enabled || isSaved || busy}
                    className="input input-bordered input-sm w-full text-right"
                  />
                  </label>
                  {memberBonusField(row, 'desktop')}
                  </div>
                  {(!isSaved || financial) && <p className="mt-2 text-sm font-semibold tabular-nums">Total: {payoutCashText(row.amount)}</p>}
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
        <div className="theme-panel-raised p-3 theme-actions justify-between text-sm font-['Cinzel',serif]">
          <span className="font-bold text-primary">Totals:</span>
          <div className="theme-actions text-xs font-semibold">
            <span>Shares: {totalShares.toFixed(2)}</span>
            <span>Amount: ${totalAmount.toLocaleString()}</span>
          </div>
        </div>

        {rows.map(row => (
          <div key={row.memberId} className={`theme-panel-raised p-4 ${!row.enabled ? 'opacity-50' : ''}`}>
            {/* Row header: Checkbox + Member name + Paid status */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-base-content/10">
              <label className="flex items-center gap-2 cursor-pointer min-w-0">
                <input 
                  type="checkbox"
                    aria-label={`Include ${row.member} in payout`}
                  checked={row.enabled} 
                  onChange={() => handleToggleEnabled(row.memberId)} 
                  disabled={isSaved || busy}
                  className="checkbox checkbox-primary checkbox-sm cursor-pointer"
                />
                <span className={`font-['Cinzel',serif] font-bold text-sm min-w-0 [overflow-wrap:anywhere] ${!row.enabled ? 'line-through text-base-content/40' : 'text-primary'}`}>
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
            <div className="payout-fields grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 my-3 text-xs">
              <div className="flex flex-col min-w-0 gap-1">
                <label htmlFor={`${panelId}-shares-${row.memberId}`} className="theme-text-muted font-medium">Earned Shares:</label>
                <input
                  id={`${panelId}-shares-${row.memberId}`}
                  type="number"
                    aria-label={`Earned shares for ${row.member}`}
                    aria-describedby={`${helpId} ${statusId}`}
                  step="0.25"
                  min="0"
                  max="2"
                  value={row.shares} 
                  onChange={(e) => handleShareChange(row.memberId, e.target.value)} 
                  disabled={!row.enabled || isSaved || busy}
                  className="input input-bordered input-sm w-full text-right" 
                />
              </div>
              <div className="flex flex-col min-w-0 gap-1">
                <label htmlFor={`${panelId}-amount-${row.memberId}`} className="theme-text-muted font-medium">Base amount ($):</label>
                <CashDraftInput
                  id={`${panelId}-amount-${row.memberId}`}
                  label={`Amount ($) for ${row.member}`}
                  describedBy={`${helpId} ${statusId}`}
                  invalid={!isSaved && invalidCashDraft(baseOverrides[row.memberId])}
                  value={isSaved ? (row.baseAmountCash ?? row.amount) : (baseOverrides[row.memberId] ?? String(row.baseAmountCash ?? 0))}
                  onChange={(val) => handleAmountChange(row.memberId, val)}
                  disabled={!row.enabled || isSaved || busy}
                  className="input input-bordered input-sm w-full text-right"
                />
              </div>
              <div className="min-w-0 min-[360px]:col-span-2">{memberFinancialFields(row, 'mobile')}</div>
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
      <div className="mt-6 theme-actions">
        {!isSaved && (
          <>
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={handleRecalculateClick}>
              <Icon name="refresh" /> Recalculate
            </button>
            <button className="btn btn-error btn-sm" disabled={busy} onClick={handleResetClick}>
              <Icon name="reset" /> Reset
            </button>
          </>
        )}
        <button 
          className="btn btn-primary btn-sm" 
          onClick={handleAcceptPayout} 
          disabled={!reportName || !savedReport || busy || isSaved || !validBudget || paymentStateStale}
        >
          {isSaving ? <><span aria-hidden="true" className="loading loading-spinner loading-xs"></span> Saving payout…</> : isSaved ? <><Icon name="check" /> Saved</> : saveError ? 'Retry Accept Payout' : <><Icon name="check" /> Accept Payout</>}
        </button>
        {(!reportName || !savedReport) && (
          <span className="text-error text-xs">Cannot save payout unless the current report is saved.</span>
        )}
        <div id={statusId} role={saveError ? "alert" : "status"} aria-live={saveError ? "assertive" : "polite"} aria-atomic="true" className={`${saveMsg ? "theme-status" : "text-sm"} ${saveError ? "text-error" : "theme-text-muted"}`}>{isSaving || pendingMember !== null ? 'Saving payout change…' : saveMsg}{saveError && <button className="btn btn-xs btn-ghost ml-2" disabled={busy} onClick={() => window.location.reload()}>Reload report</button>}</div>
      </div>
    </div>
  );
};
