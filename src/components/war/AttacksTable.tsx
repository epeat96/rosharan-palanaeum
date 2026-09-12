import React, { useState, useMemo, useEffect } from 'react';
import type { MemberAttackMetrics } from './types';
import { WAR_CONFIG } from '../../lib/warConfig';

interface AttacksTableProps {
  members: MemberAttackMetrics[];
  onExportCsv: () => void;
}

const TIER_COLORS: Record<string, string> = {
  '2.0x': 'text-success',
  '1.5x': 'text-emerald-400',
  '1.25x': 'text-info',
  '1.0x': 'text-base-content',
  '0.75x': 'text-warning',
  '0.5x': 'text-error',
};

const ALL_COLUMNS = [
  { key: 'member', label: 'Member', defaultVisible: true },
  { key: 'rank', label: 'Rank (Min)', defaultVisible: true },
  { key: 'inside', label: 'Inside', defaultVisible: true },
  { key: 'validOutside', label: 'Valid Outside', defaultVisible: true },
  { key: 'invalidOutside', label: 'Invalid Outside', defaultVisible: false },
  { key: 'defensiveHosps', label: 'Def. Hosps', defaultVisible: true },
  { key: 'defensiveRevives', label: 'Def. Revives', defaultVisible: true },
  { key: 'offensiveRevives', label: 'Off. Revives', defaultVisible: true },
  { key: 'validScore', label: 'Valid Score', defaultVisible: true },
  { key: 'effectiveShares', label: 'Earned Shares', defaultVisible: true },
  { key: 'losses', label: 'Hits Fed', defaultVisible: true },
] as const;

export default function AttacksTable({ members, onExportCsv }: AttacksTableProps) {
  const [sortConfig, setSortConfig] = useState<{ key: keyof MemberAttackMetrics, direction: 'asc' | 'desc' } | null>(null);
  const [visibleCols, setVisibleCols] = useState<Set<string>>(() => {
    return new Set(ALL_COLUMNS.filter(c => c.defaultVisible).map(c => c.key));
  });
  const [detailsOpen, setDetailsOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth >= 768) {
      setDetailsOpen(true);
    }
  }, []);

  const toggleColumn = (key: string) => {
    setVisibleCols(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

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

  const requestSort = (key: keyof MemberAttackMetrics) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  return (
    <div className="card bg-base-300 border border-base-content/10 p-4 shadow-md">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <h3 className="font-['Cinzel',serif] text-sm md:text-base tracking-wider uppercase text-primary">
          ⚔️ Member Attacks &amp; Score
        </h3>
        <button
          onClick={onExportCsv}
          className="btn btn-primary btn-sm shrink-0 flex items-center gap-2 self-start sm:self-auto"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          <span className="text-xs font-medium uppercase tracking-wider">Export CSV</span>
        </button>
      </div>

      {/* Column toggles */}
      <details
        open={detailsOpen}
        onToggle={(e) => setDetailsOpen(e.currentTarget.open)}
        className="md:open collapse collapse-arrow bg-base-100 md:bg-transparent rounded border border-base-content/10 md:border-0 mb-2"
      >
        <summary className="collapse-title md:hidden text-xs py-1 min-h-0 font-medium">⚙️ Toggle Columns</summary>
        <div className="collapse-content flex gap-2 text-xs flex-wrap pt-2 md:pt-0 md:p-0">
          {ALL_COLUMNS.map(col => (
            <label key={col.key} className="flex items-center gap-1.5 cursor-pointer text-xs py-1 px-1.5 rounded hover:bg-base-200">
              <input 
                type="checkbox" 
                checked={visibleCols.has(col.key)} 
                onChange={() => toggleColumn(col.key)} 
                className="checkbox checkbox-xs checkbox-primary"
              />
              <span>{col.label}</span>
            </label>
          ))}
        </div>
      </details>

      {/* Desktop view */}
      <div className="hidden md:block overflow-x-auto">
        <table className="table table-sm table-zebra w-full">
          <thead>
            <tr>
              {ALL_COLUMNS.filter(col => visibleCols.has(col.key)).map(col => (
                <th
                  key={col.key}
                  onClick={() => requestSort(col.key as keyof MemberAttackMetrics)}
                  className={`font-['Cinzel',serif] text-xs tracking-wider uppercase text-primary cursor-pointer select-none whitespace-nowrap ${col.key === 'member' ? 'text-left' : 'text-right'}`}
                >
                  {col.label}
                  {sortConfig?.key === col.key ? (sortConfig.direction === 'asc' ? ' ↑' : ' ↓') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortedMembers.map((m) => {
              const rankFloor = WAR_CONFIG.rankFloors[m.rank];
              const floorDisplay = rankFloor !== undefined ? `(${rankFloor})` : '(0)';
              return (
                <tr key={m.attackerId}>
                  {visibleCols.has('member') && (
                    <td className="text-left font-medium whitespace-nowrap">{m.member}</td>
                  )}
                  {visibleCols.has('rank') && (
                    <td className="text-right whitespace-nowrap">
                      {m.rank} <span className="opacity-60 text-xs">{floorDisplay}</span>
                    </td>
                  )}
                  {visibleCols.has('inside') && (
                    <td className="text-right whitespace-nowrap">{m.inside}</td>
                  )}
                  {visibleCols.has('validOutside') && (
                    <td className="text-right whitespace-nowrap">{m.validOutside}</td>
                  )}
                  {visibleCols.has('invalidOutside') && (
                    <td className="text-right whitespace-nowrap">{m.invalidOutside}</td>
                  )}
                  {visibleCols.has('defensiveHosps') && (
                    <td className="text-right whitespace-nowrap">{m.defensiveHosps}</td>
                  )}
                  {visibleCols.has('defensiveRevives') && (
                    <td className="text-right whitespace-nowrap">{m.defensiveRevives}</td>
                  )}
                  {visibleCols.has('offensiveRevives') && (
                    <td className="text-right whitespace-nowrap">{m.offensiveRevives}</td>
                  )}
                  {visibleCols.has('validScore') && (
                    <td className="text-right whitespace-nowrap">{m.validScore.toFixed(1)}</td>
                  )}
                  {visibleCols.has('effectiveShares') && (
                    <td className={`text-right whitespace-nowrap font-bold ${TIER_COLORS[m.shareTier] || 'text-base-content'}`}>
                      {m.effectiveShares.toFixed(2)}x
                    </td>
                  )}
                  {visibleCols.has('losses') && (
                    <td className="text-right whitespace-nowrap">
                      {m.losses === 0 ? '—' : <span className="text-error font-medium">{m.losses}</span>}
                    </td>
                  )}
                </tr>
              );
            })}
            {sortedMembers.length === 0 && (
              <tr>
                <td
                  colSpan={ALL_COLUMNS.filter(col => visibleCols.has(col.key)).length}
                  className="text-center py-4 text-base-content/60 italic"
                >
                  No attack data available.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile view */}
      <div className="md:hidden flex flex-col gap-3 mt-3">
        {sortedMembers.map((m) => {
          const rankFloor = WAR_CONFIG.rankFloors[m.rank];
          const floorDisplay = rankFloor !== undefined ? `(${rankFloor})` : '(0)';
          return (
            <div key={m.attackerId} className="card bg-base-100 border border-base-content/10 p-3 shadow-sm">
              {visibleCols.has('member') && (
                <div className="flex items-center justify-between pb-2 border-b border-base-content/10 mb-2">
                  <span className="font-['Cinzel',serif] font-bold text-sm text-primary">
                    {m.member}
                  </span>
                  {visibleCols.has('effectiveShares') && (
                    <span className={`font-bold text-xs ${TIER_COLORS[m.shareTier] || 'text-base-content'}`}>
                      {m.effectiveShares.toFixed(2)}x
                    </span>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                {visibleCols.has('rank') && (
                  <div className="flex justify-between items-center py-0.5 border-b border-base-content/5">
                    <span className="text-base-content/70">Rank:</span>
                    <span className="font-medium">
                      {m.rank} <span className="opacity-60 text-[10px]">{floorDisplay}</span>
                    </span>
                  </div>
                )}
                {visibleCols.has('inside') && (
                  <div className="flex justify-between items-center py-0.5 border-b border-base-content/5">
                    <span className="text-base-content/70">Inside:</span>
                    <span className="font-medium">{m.inside}</span>
                  </div>
                )}
                {visibleCols.has('validOutside') && (
                  <div className="flex justify-between items-center py-0.5 border-b border-base-content/5">
                    <span className="text-base-content/70">Valid Outside:</span>
                    <span className="font-medium">{m.validOutside}</span>
                  </div>
                )}
                {visibleCols.has('invalidOutside') && (
                  <div className="flex justify-between items-center py-0.5 border-b border-base-content/5">
                    <span className="text-base-content/70">Invalid Outside:</span>
                    <span className="font-medium">{m.invalidOutside}</span>
                  </div>
                )}
                {visibleCols.has('defensiveHosps') && (
                  <div className="flex justify-between items-center py-0.5 border-b border-base-content/5">
                    <span className="text-base-content/70">Def. Hosps:</span>
                    <span className="font-medium">{m.defensiveHosps}</span>
                  </div>
                )}
                {visibleCols.has('defensiveRevives') && (
                  <div className="flex justify-between items-center py-0.5 border-b border-base-content/5">
                    <span className="text-base-content/70">Def. Revives:</span>
                    <span className="font-medium">{m.defensiveRevives}</span>
                  </div>
                )}
                {visibleCols.has('offensiveRevives') && (
                  <div className="flex justify-between items-center py-0.5 border-b border-base-content/5">
                    <span className="text-base-content/70">Off. Revives:</span>
                    <span className="font-medium">{m.offensiveRevives}</span>
                  </div>
                )}
                {visibleCols.has('validScore') && (
                  <div className="flex justify-between items-center py-0.5 border-b border-base-content/5">
                    <span className="text-base-content/70">Valid Score:</span>
                    <span className="font-medium">{m.validScore.toFixed(1)}</span>
                  </div>
                )}
                {!visibleCols.has('member') && visibleCols.has('effectiveShares') && (
                  <div className="flex justify-between items-center py-0.5 border-b border-base-content/5">
                    <span className="text-base-content/70">Earned Shares:</span>
                    <span className={`font-bold ${TIER_COLORS[m.shareTier] || 'text-base-content'}`}>
                      {m.effectiveShares.toFixed(2)}x
                    </span>
                  </div>
                )}
                {visibleCols.has('losses') && (
                  <div className="flex justify-between items-center py-0.5 border-b border-base-content/5">
                    <span className="text-base-content/70">Hits Fed:</span>
                    <span className="font-medium">
                      {m.losses === 0 ? '—' : <span className="text-error font-medium">{m.losses}</span>}
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {sortedMembers.length === 0 && (
          <div className="text-center py-4 text-base-content/60 italic text-xs">
            No attack data available.
          </div>
        )}
      </div>
    </div>
  );
}
