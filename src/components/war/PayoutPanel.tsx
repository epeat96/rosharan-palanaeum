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

  const recalculate = useCallback((newRows: PayoutRow[], budget: number) => {
    const totalShares = newRows.reduce((sum, r) => sum + r.shares, 0);
    if (totalShares > 0) {
      newRows.forEach(r => r.amount = Math.round(budget * (r.shares / totalShares)));
    } else {
      newRows.forEach(r => r.amount = 0);
    }
    setRows([...newRows]);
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
        amount: 0
      }));

    recalculate(initialRows, budget);
    setShowPanel(true);
  };

  const handleShareChange = (memberId: number, newShares: string) => {
    const sharesNum = Number(newShares);
    setRows(prevRows => 
      prevRows.map(r => 
        r.memberId === memberId ? { ...r, shares: isNaN(sharesNum) ? 0 : sharesNum } : r
      )
    );
  };

  const handleRecalculateClick = () => {
    recalculate([...rows], Number(budgetInput));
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
    } catch (err: any) {
      setSaveMsg(`Error: ${err.message || String(err)}`);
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

  const totalShares = rows.reduce((sum, r) => sum + r.shares, 0);
  const totalAmount = rows.reduce((sum, r) => sum + r.amount, 0);

  return (
    <div className="payout-panel mt-6">
      <table className="w-full text-left">
        <thead>
          <tr>
            <th>Member</th>
            <th>Earned Shares</th>
            <th>Amount ($)</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.memberId}>
              <td>{row.member}</td>
              <td>
                <input 
                  type="number" 
                  step="0.25" 
                  value={row.shares} 
                  onChange={(e) => handleShareChange(row.memberId, e.target.value)} 
                  className="parchment-input w-24 text-right" 
                />
              </td>
              <td>{row.amount.toLocaleString()}</td>
              <td>
                <a href={buildPaymentUrl(row.memberId, row.amount)} target="_blank" rel="noopener noreferrer" className="text-gem-light hover:text-gold-shine">
                  💳 Pay
                </a>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td className="font-bold">Totals</td>
            <td className="font-bold">{totalShares}</td>
            <td className="font-bold">{totalAmount.toLocaleString()}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>

      <div className="mt-4 flex items-center gap-4">
        <button className="btn-gold mr-4" onClick={handleRecalculateClick}>
          🔄 Recalculate
        </button>
        <button 
          className="btn-gold" 
          onClick={handleAcceptPayout} 
          disabled={!reportName || isSaving}
        >
          ✅ Accept Payout
        </button>
        {!reportName && (
          <span className="text-red-500">Cannot save payout unless the current report is saved.</span>
        )}
        {saveMsg && (
          <span className="ml-4">{saveMsg}</span>
        )}
      </div>
    </div>
  );
};
