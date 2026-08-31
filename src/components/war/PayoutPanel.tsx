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
  
  // When focused, show raw number (or empty string). When blurred, show formatted string.
  const displayValue = isFocused 
    ? value.toString() 
    : (value === '' ? '' : Number(value).toLocaleString());

  return (
    <input
      type={isFocused ? "number" : "text"}
      value={displayValue}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      onChange={(e) => onChange(e.target.value)}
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
    if (totalShares > 0) {
      newRows.forEach(r => r.amount = r.enabled ? Math.floor(budget * (r.shares / totalShares)) : 0);
    } else {
      newRows.forEach(r => r.amount = 0);
    }
    setRows([...newRows]);
    setIsSaved(false); // require saving again if recalculated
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
    <div className="payout-panel mt-6">
      <div className="flex items-center gap-4 mb-4">
        <label className="font-bold">Total Budget ($):</label>
        <FormattedNumberInput 
          value={budgetInput}
          onChange={(val) => {
            setBudgetInput(val);
            setIsSaved(false);
          }}
          disabled={isSaved}
          className="parchment-input w-32 disabled:opacity-50 text-right" 
          placeholder="0"
        />
      </div>
      <table className="w-full text-left">
        <thead>
          <tr>
            <th className="w-8"></th>
            <th>Member</th>
            <th>Earned Shares</th>
            <th>Amount ($)</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.memberId} style={{ opacity: row.enabled ? 1 : 0.5 }}>
              <td>
                <input 
                  type="checkbox" 
                  checked={row.enabled} 
                  onChange={() => handleToggleEnabled(row.memberId)} 
                  disabled={isSaved}
                  className="cursor-pointer w-4 h-4 disabled:opacity-50"
                />
              </td>
              <td className={!row.enabled ? 'line-through text-gray-500' : ''}>
                {row.member} {row.paid && <span className="ml-2 text-green-400 text-xs">(Paid by {row.paidBy || 'Unknown'})</span>}
              </td>
              <td>
                <input 
                  type="number" 
                  step="0.25"
                  min="0"
                  max="2"
                  value={row.shares} 
                  onChange={(e) => handleShareChange(row.memberId, e.target.value)} 
                  disabled={!row.enabled || isSaved}
                  className="parchment-input w-24 text-right disabled:opacity-50" 
                />
              </td>
              <td>
                <FormattedNumberInput
                  value={row.amount}
                  onChange={(val) => handleAmountChange(row.memberId, val)}
                  disabled={!row.enabled || isSaved}
                  className="parchment-input w-28 text-right disabled:opacity-50"
                />
              </td>
              <td>
                <a 
                  href={isSaved && row.enabled && row.amount > 0 && !row.paid ? buildPaymentUrl(row.memberId, row.amount) : undefined} 
                  target={isSaved && row.enabled && row.amount > 0 && !row.paid ? "_blank" : undefined} 
                  rel="noopener noreferrer" 
                  className={`${row.paid ? 'text-green-500' : 'text-gem-light hover:text-gold-shine'} ${(!isSaved || !row.enabled || row.amount <= 0 || row.paid) ? 'pointer-events-none opacity-50 cursor-not-allowed' : ''}`}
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
        </tbody>
        <tfoot>
          <tr>
            <td></td>
            <td className="font-bold">Totals</td>
            <td className="font-bold">{totalShares}</td>
            <td className="font-bold">{totalAmount.toLocaleString()}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>

      <div className="mt-4 flex items-center gap-4">
        {!isSaved && (
          <>
            <button className="btn-gold mr-2" onClick={handleRecalculateClick}>
              🔄 Recalculate
            </button>
            <button className="btn-crimson mr-4" onClick={handleResetClick}>
              ⏪ Reset
            </button>
          </>
        )}
        <button 
          className="btn-gold" 
          onClick={handleAcceptPayout} 
          disabled={!reportName || isSaving || isSaved || Number(budgetInput) <= 0}
        >
          {isSaved ? '✅ Saved' : '✅ Accept Payout'}
        </button>
        {!reportName && (
          <span className="text-red-500">Cannot save payout unless the current report is saved.</span>
        )}
        {saveMsg && (
          <span className="ml-4 text-sm">{saveMsg}</span>
        )}
      </div>
    </div>
  );
};
