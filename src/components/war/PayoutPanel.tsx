import { useState, useCallback, useEffect } from 'react';
import { apiFetch } from '../../lib/api-client';
import type { MemberAttackMetrics, ReportMeta, PayoutRow } from './types';

interface PayoutPanelProps {
  members: MemberAttackMetrics[];
  meta: ReportMeta;
  reportName: string | null;
  initialPayout?: {
    budget: number;
    distribution: PayoutRow[];
  };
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

export const PayoutPanel = ({ members, meta, reportName, initialPayout }: PayoutPanelProps) => {
  const [budgetInput, setBudgetInput] = useState<string>('');
  const [rows, setRows] = useState<PayoutRow[]>([]);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveMsg, setSaveMsg] = useState<string>('');
  const [isSaved, setIsSaved] = useState<boolean>(false);

  useEffect(() => {
    if (initialPayout && initialPayout.distribution.length > 0) {
      setBudgetInput(initialPayout.budget.toString());
      setRows(initialPayout.distribution);
      setIsSaved(true);
    } else {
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
  }, [initialPayout, members]);

  const recalculate = useCallback((newRows: PayoutRow[], budget: number) => {
    const totalShares = newRows.reduce((sum, r) => sum + (r.enabled ? r.shares : 0), 0);
    const updated = newRows.map(r => ({
      ...r,
      amount: r.enabled && totalShares > 0 ? Math.floor(budget * (r.shares / totalShares)) : 0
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
        r.memberId === memberId ? { ...r, enabled: !r.enabled } : r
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

  const handleAcceptPayout = async () => {
    if (!reportName) return;
    setIsSaving(true);
    setSaveMsg('');
    try {
      await apiFetch('/api/war/payouts', {
        method: 'POST',
        body: JSON.stringify({
          name: reportName,
          budget: Number(budgetInput),
          distribution: rows
        })
      });
      setSaveMsg('Payout saved successfully.');
      setIsSaved(true);
    } catch (err: any) {
      setSaveMsg(`Error: ${err.message || String(err)}`);
      setIsSaved(false);
    } finally {
      setIsSaving(false);
    }
  };

  const buildPaymentUrl = (memberId: number, amount: number) => {
    return `https://www.torn.com/factions.php?step=your&type=1#/tab=controls&addMoneyTo=${memberId}&money=${Math.floor(amount)}`;
  };

  const handleMarkPaid = async (e: React.MouseEvent, memberId: number, amount: number) => {
    e.preventDefault();
    if (!isSaved || !reportName) {
      return;
    }
    
    // Explicitly open the link here to avoid React state updates cancelling the navigation
    window.open(buildPaymentUrl(memberId, amount), '_blank');
    
    const payerName = localStorage.getItem('rosharan_player_name') || 'Unknown';

    // Update local state to strike out the member
    const newRows = rows.map(r => r.memberId === memberId ? { ...r, paid: true, paidBy: payerName } : r);
    setRows(newRows);
    
    // Save state back to backend so we don't lose progress
    try {
      await apiFetch('/api/war/payouts', {
        method: 'POST',
        body: JSON.stringify({
          name: reportName,
          budget: Number(budgetInput),
          distribution: newRows
        })
      });
    } catch (err) {
      console.error('Failed to update payout state', err);
    }
  };

  const totalShares = rows.reduce((sum, r) => sum + (r.enabled ? r.shares : 0), 0);
  const totalAmount = rows.reduce((sum, r) => sum + r.amount, 0);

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
          disabled={isSaved}
          className="input input-bordered input-sm w-40 text-right" 
          placeholder="0"
        />
      </div>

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
                    disabled={isSaved}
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
                    disabled={!row.enabled || isSaved}
                    className="input input-bordered input-sm w-20 text-right" 
                  />
                </td>
                <td className="text-right">
                  <FormattedNumberInput
                    value={row.amount}
                    onChange={(val) => handleAmountChange(row.memberId, val)}
                    disabled={!row.enabled || isSaved}
                    className="input input-bordered input-sm w-28 text-right"
                  />
                </td>
                <td className="text-center">
                  <a 
                    href={isSaved && row.enabled && row.amount > 0 && !row.paid ? buildPaymentUrl(row.memberId, row.amount) : undefined} 
                    target={isSaved && row.enabled && row.amount > 0 && !row.paid ? "_blank" : undefined} 
                    rel="noopener noreferrer" 
                    className={`btn btn-xs ${row.paid ? 'btn-ghost text-success' : 'btn-primary'} ${(!isSaved || !row.enabled || row.amount <= 0 || row.paid) ? 'pointer-events-none opacity-50' : ''}`}
                    onClick={(e) => {
                      e.preventDefault();
                      if (isSaved && row.enabled && row.amount > 0 && !row.paid) {
                        handleMarkPaid(e, row.memberId, row.amount);
                      }
                    }}
                    title={!isSaved ? "Save payout first to enable payment links" : row.paid ? "Already paid" : ""}
                  >
                    {row.paid ? '✅ Paid' : '💳 Pay'}
                  </a>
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
                  disabled={isSaved}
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
                  disabled={!row.enabled || isSaved}
                  className="input input-bordered input-sm w-full text-right" 
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-base-content/70 font-medium">Amount ($):</label>
                <FormattedNumberInput
                  value={row.amount}
                  onChange={(val) => handleAmountChange(row.memberId, val)}
                  disabled={!row.enabled || isSaved}
                  className="input input-bordered input-sm w-full text-right"
                />
              </div>
            </div>

            {/* Pay button */}
            <div className="pt-2 border-t border-base-content/10">
              <a 
                href={isSaved && row.enabled && row.amount > 0 && !row.paid ? buildPaymentUrl(row.memberId, row.amount) : undefined} 
                target={isSaved && row.enabled && row.amount > 0 && !row.paid ? "_blank" : undefined} 
                rel="noopener noreferrer" 
                className={`btn btn-sm w-full ${row.paid ? 'btn-ghost text-success' : 'btn-primary'} ${(!isSaved || !row.enabled || row.amount <= 0 || row.paid) ? 'pointer-events-none opacity-50' : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  if (isSaved && row.enabled && row.amount > 0 && !row.paid) {
                    handleMarkPaid(e, row.memberId, row.amount);
                  }
                }}
                title={!isSaved ? "Save payout first to enable payment links" : row.paid ? "Already paid" : ""}
              >
                {row.paid ? '✅ Paid' : `💳 Pay $${row.amount.toLocaleString()}`}
              </a>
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
            <button className="btn btn-primary btn-sm" onClick={handleRecalculateClick}>
              🔄 Recalculate
            </button>
            <button className="btn btn-error btn-sm" onClick={handleResetClick}>
              ⏪ Reset
            </button>
          </>
        )}
        <button 
          className="btn btn-primary btn-sm" 
          onClick={handleAcceptPayout} 
          disabled={!reportName || isSaving || isSaved || Number(budgetInput) <= 0}
        >
          {isSaving ? <span className="loading loading-spinner loading-xs"></span> : isSaved ? '✅ Saved' : '✅ Accept Payout'}
        </button>
        {!reportName && (
          <span className="text-error text-xs">Cannot save payout unless the current report is saved.</span>
        )}
        {saveMsg && (
          <span className="text-xs text-base-content/80">{saveMsg}</span>
        )}
      </div>
    </div>
  );
};
