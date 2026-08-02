import React from 'react';
import type { MemberReviveMetrics } from './types';

interface RevivesTableProps {
  members: MemberReviveMetrics[];
  onExportCsv: () => void;
}

export const RevivesTable: React.FC<RevivesTableProps> = ({ members, onExportCsv }) => {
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
              <th className="p-2 border-b border-white/10">Member</th>
              <th className="p-2 border-b border-white/10">Total</th>
              <th className="p-2 border-b border-white/10">Successful</th>
              <th className="p-2 border-b border-white/10">Offensive</th>
              <th className="p-2 border-b border-white/10">Defensive</th>
              <th className="p-2 border-b border-white/10">Failed (Unsuccessful)</th>
              <th className="p-2 border-b border-white/10">Avg Chance %</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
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
