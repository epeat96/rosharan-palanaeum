import React, { useState, useMemo } from 'react';
import type { MemberReviveMetrics } from './types';

interface RevivesTableProps {
  members: MemberReviveMetrics[];
  onExportCsv: () => void;
}

const COLUMNS = [
  { key: 'member', label: 'Member', align: 'left' },
  { key: 'total', label: 'Total', align: 'right' },
  { key: 'successful', label: 'Successful', align: 'right' },
  { key: 'offensive', label: 'Offensive', align: 'right' },
  { key: 'defensive', label: 'Defensive', align: 'right' },
  { key: 'failed', label: 'Failed (Unsuccessful)', align: 'right' },
  { key: 'avgChancePct', label: 'Avg Chance %', align: 'right' },
] as const;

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
    <div className="flex flex-col">
      <div className="flex justify-between items-center mb-4">
        <h3 className="font-['Cinzel',serif] text-sm md:text-base tracking-wider uppercase text-primary">💉 Member Revives</h3>
        <button className="btn btn-primary btn-sm" onClick={onExportCsv}>
          Export CSV
        </button>
      </div>

      {/* Desktop view */}
      <div className="hidden md:block overflow-x-auto card bg-base-300 border border-base-content/10 shadow-md">
        <table className="table table-sm table-zebra w-full">
          <thead>
            <tr>
              {COLUMNS.map(col => (
                <th
                  key={col.key}
                  onClick={() => requestSort(col.key as keyof MemberReviveMetrics)}
                  className={`font-['Cinzel',serif] text-xs tracking-wider uppercase text-primary cursor-pointer select-none whitespace-nowrap ${col.align === 'left' ? 'text-left' : 'text-right'}`}
                >
                  {col.label}
                  {sortConfig?.key === col.key ? (sortConfig.direction === 'asc' ? ' ↑' : ' ↓') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortedMembers.map((m) => (
              <tr key={m.member}>
                <td className="text-left font-medium whitespace-nowrap">{m.member}</td>
                <td className="text-right whitespace-nowrap">{m.total}</td>
                <td className="text-right whitespace-nowrap">{m.successful}</td>
                <td className="text-right whitespace-nowrap text-warning">{m.offensive}</td>
                <td className="text-right whitespace-nowrap text-info">{m.defensive}</td>
                <td className="text-right whitespace-nowrap text-error">{m.failed}</td>
                <td className="text-right whitespace-nowrap">{m.avgChancePct.toFixed(1)}%</td>
              </tr>
            ))}
            {members.length === 0 && (
              <tr>
                <td colSpan={7} className="text-center py-4 text-base-content/60 italic">
                  No revive data available.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile view */}
      <div className="md:hidden flex flex-col gap-3">
        {sortedMembers.map((m) => (
          <div key={m.member} className="card bg-base-300 border border-base-content/10 p-3 shadow-sm">
            <div className="flex items-center justify-between pb-2 border-b border-base-content/10 mb-2">
              <span className="font-['Cinzel',serif] font-bold text-sm text-primary">
                {m.member}
              </span>
              <span className="badge badge-sm badge-outline badge-primary font-['Cinzel',serif]">
                {m.total} Total
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              <div className="flex justify-between items-center py-0.5 border-b border-base-content/5">
                <span className="text-base-content/70">Successful:</span>
                <span className="font-medium">{m.successful}</span>
              </div>
              <div className="flex justify-between items-center py-0.5 border-b border-base-content/5">
                <span className="text-base-content/70">Offensive:</span>
                <span className="font-medium text-warning">{m.offensive}</span>
              </div>
              <div className="flex justify-between items-center py-0.5 border-b border-base-content/5">
                <span className="text-base-content/70">Defensive:</span>
                <span className="font-medium text-info">{m.defensive}</span>
              </div>
              <div className="flex justify-between items-center py-0.5 border-b border-base-content/5">
                <span className="text-base-content/70">Failed:</span>
                <span className="font-medium text-error">{m.failed}</span>
              </div>
              <div className="flex justify-between items-center py-0.5 border-b border-base-content/5 col-span-2">
                <span className="text-base-content/70">Avg Chance %:</span>
                <span className="font-medium">{m.avgChancePct.toFixed(1)}%</span>
              </div>
            </div>
          </div>
        ))}
        {members.length === 0 && (
          <div className="text-center py-4 text-base-content/60 italic text-xs">
            No revive data available.
          </div>
        )}
      </div>
    </div>
  );
};
