import React, { useState, useMemo } from 'react';
import type { MemberReviveMetrics } from './types';

interface RevivesTableProps {
  members: MemberReviveMetrics[];
  onExportCsv: () => void;
}

export const RevivesTable: React.FC<RevivesTableProps> = ({ members, onExportCsv }) => {
  const [sortConfig, setSortConfig] = useState<{ key: keyof MemberReviveMetrics, direction: 'asc' | 'desc' } | null>(null);

  const sortedMembers = useMemo(() => {
    const sortableMembers = [...members];
    if (sortConfig !== null) {
      sortableMembers.sort((a, b) => {
        if (a[sortConfig.key] < b[sortConfig.key]) {
          return sortConfig.direction === 'asc' ? -1 : 1;
        }
        if (a[sortConfig.key] > b[sortConfig.key]) {
          return sortConfig.direction === 'asc' ? 1 : -1;
        }
        return 0;
      });
    }
    return sortableMembers;
  }, [members, sortConfig]);

  const requestSort = (key: keyof MemberReviveMetrics) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-bold">💉 Member Revives</h2>
        <button className="btn-gold" onClick={onExportCsv}>
          Export CSV
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse gem-table">
          <thead>
            <tr>
              {[
                { key: 'member', label: 'Member' },
                { key: 'total', label: 'Total' },
                { key: 'successful', label: 'Successful' },
                { key: 'offensive', label: 'Offensive' },
                { key: 'defensive', label: 'Defensive' },
                { key: 'failed', label: 'Failed (Unsuccessful)' },
                { key: 'avgChancePct', label: 'Avg Chance %' },
              ].map(col => (
                <th key={col.key} onClick={() => requestSort(col.key as keyof MemberReviveMetrics)} className="p-2 border-b border-white/10 cursor-pointer select-none">
                  {col.label}
                  {sortConfig?.key === col.key ? (sortConfig.direction === 'asc' ? ' ↑' : ' ↓') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortedMembers.map((m) => (
              <tr key={m.member} className="border-b border-white/5 hover:bg-white/5">
                <td className="p-2">{m.member}</td>
                <td className="p-2">{m.total}</td>
                <td className="p-2">{m.successful}</td>
                <td className="p-2" style={{ color: '#fb923c' }}>{m.offensive}</td>
                <td className="p-2" style={{ color: '#38bdf8' }}>{m.defensive}</td>
                <td className="p-2" style={{ color: '#f87171' }}>{m.failed}</td>
                <td className="p-2">{m.avgChancePct.toFixed(1)}%</td>
              </tr>
            ))}
            {members.length === 0 && (
              <tr>
                <td colSpan={7} className="p-4 text-center text-gray-400">
                  No revive data available.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
