import { useState, useCallback, useEffect } from 'react';
import { apiFetch } from '../../lib/api-client';
import type { MemberAttackMetrics, ReportMeta, PayoutRow } from './types';

interface PayoutPanelProps {
  members: MemberAttackMetrics[];
  meta: ReportMeta;
  reportName: string | null;
}

export const PayoutPanel = ({ members, meta, reportName }: PayoutPanelProps) => {
  const [showPanel, setShowPanel] = useState<boolean>(false);
  const [budgetInput, setBudgetInput] = useState<string>('');
  const [rows, setRows] = useState<PayoutRow[]>([]);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveMsg, setSaveMsg] = useState<string>('');
  const [isSaved, setIsSaved] = useState<boolean>(false);

  const recalculate = useCallback((newRows: PayoutRow[], budget: number) => {
    const totalShares = newRows.reduce((sum, r) => sum + (r.enabled ? r.shares : 0), 0);
    if (totalShares > 0) {
      newRows.forEach(r => r.amount = r.enabled ? Math.round(budget * (r.shares / totalShares)) : 0);
    } else {
      newRows.forEach(r => r.amount = 0);
    }
    setRows([...newRows]);
    setIsSaved(false); // require saving again if recalculated
  }, []);

  const handleExecuteClick = () => {
    const budget = Number(budgetInput);
    if (budget <= 0) return;

    const initialRows: PayoutRow[] = members
      .filter(m => m.effectiveShares > 0)
      .map(m => ({
        memberId: m.attackerId,
        member: m.member,
        shares: m.effectiveShares,
        amount: 0,
        enabled: true
      }));

    recalculate(initialRows, budget);
    setShowPanel(true);
    setIsSaved(false);
  };

  const handleShareChange = (memberId: number, newShares: string) => {
    const sharesNum = Math.min(Math.max(Number(newShares), 0), 2); // restrict to 0-2
    setRows(prevRows => 
      prevRows.map(r => 
        r.memberId === memberId ? { ...r, shares: isNaN(sharesNum) ? 0 : sharesNum } : r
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
        enabled: true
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
    return `https://www.torn.com/factions.php?step=profile&ID=${meta.ourFactionId}#/tab=controls&addMoneyTo=${memberId}&money=${Math.round(amount)}`;
  };

  if (!showPanel) {
    return (
      <div className="flex items-center gap-4">
        <input 
          type="number" 
          value={budgetInput}
          onChange={(e) => setBudgetInput(e.target.value)}
          className="parchment-input w-32" 
          placeholder="Budget"
        />
        <button className="btn-gold" onClick={handleExecuteClick}>
          💰 Execute Payouts
        </button>
      </div>
    );
  }

  const totalShares = rows.reduce((sum, r) => sum + (r.enabled ? r.shares : 0), 0);
  const totalAmount = rows.reduce((sum, r) => sum + r.amount, 0);

  return (
    <div className="payout-panel mt-6">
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
                  className="cursor-pointer w-4 h-4"
                />
              </td>
              <td className={!row.enabled ? 'line-through text-gray-500' : ''}>{row.member}</td>
              <td>
                <input 
                  type="number" 
                  step="0.25"
                  min="0"
                  max="2"
                  value={row.shares} 
                  onChange={(e) => handleShareChange(row.memberId, e.target.value)} 
                  disabled={!row.enabled}
                  className="parchment-input w-24 text-right disabled:opacity-50" 
                />
              </td>
              <td>{row.amount.toLocaleString()}</td>
              <td>
                <a 
                  href={isSaved && row.enabled && row.amount > 0 ? buildPaymentUrl(row.memberId, row.amount) : undefined} 
                  target={isSaved && row.enabled && row.amount > 0 ? "_blank" : undefined} 
                  rel="noopener noreferrer" 
                  className={`text-gem-light hover:text-gold-shine ${(!isSaved || !row.enabled || row.amount <= 0) ? 'pointer-events-none opacity-50 cursor-not-allowed' : ''}`}
                  onClick={(e) => {
                    if (!isSaved || !row.enabled || row.amount <= 0) e.preventDefault();
                  }}
                  title={!isSaved ? "Save payout first to enable payment links" : ""}
                >
                  💳 Pay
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
        <button className="btn-gold mr-2" onClick={handleRecalculateClick}>
          🔄 Recalculate
        </button>
        <button className="btn-crimson mr-4" onClick={handleResetClick}>
          ⏪ Reset
        </button>
        <button 
          className="btn-gold" 
          onClick={handleAcceptPayout} 
          disabled={!reportName || isSaving || isSaved}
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
