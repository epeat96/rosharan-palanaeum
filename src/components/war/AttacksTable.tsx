import React, { useState, useMemo, useEffect } from 'react';
import type { MemberAttackMetrics } from './types';
import { WAR_CONFIG } from '../../lib/warConfig';
import { TableMobileSort, tableControlFocus } from '../../lib/table-accessibility-controls';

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
  { key: 'defensiveHosps', label: 'Defensive Hospitalizations', defaultVisible: true },
  { key: 'defensiveRevives', label: 'Defensive Revives', defaultVisible: true },
  { key: 'offensiveRevives', label: 'Offensive Revives', defaultVisible: true },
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
    if (key === 'member') return;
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
          type="button"
          aria-label="Export member attacks CSV"
          onClick={onExportCsv}
          className={`btn btn-primary btn-sm min-h-11 shrink-0 flex items-center gap-2 self-start sm:self-auto ${tableControlFocus}`}
        >
          <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          <span className="text-xs font-medium uppercase tracking-wider">Export CSV</span>
        </button>
      </div>

      {/* Column toggles */}
      <details
        open={detailsOpen}
        onToggle={(e) => setDetailsOpen(e.currentTarget.open)}
        className="bg-base-100 rounded border border-base-content/10 mb-3"
      >
        <summary className={`cursor-pointer text-sm p-3 min-h-11 ${tableControlFocus}`}>Toggle columns</summary>
        <fieldset className="flex gap-2 text-xs flex-wrap p-3 pt-0">
          <legend className="sr-only">Visible columns</legend>
          {ALL_COLUMNS.map(col => (
            <label key={col.key} className="flex items-center gap-2 cursor-pointer text-xs min-h-11 px-3 rounded hover:bg-base-200">
              <input
                type="checkbox"
                disabled={col.key === 'member'}
                checked={visibleCols.has(col.key)}
                onChange={() => toggleColumn(col.key)}
                className={`checkbox checkbox-sm checkbox-primary ${tableControlFocus}`}
              />
              <span>{col.label}{col.key === 'member' ? ' (always shown)' : ''}</span>
            </label>
          ))}
        </fieldset>
      </details>

      <TableMobileSort columns={ALL_COLUMNS} sort={sortConfig}
        onChange={(key, direction) => setSortConfig({ key: key as keyof MemberAttackMetrics, direction })} />
      <p role="status" aria-live="polite" aria-atomic="true" className="text-xs text-base-content/80 mb-3">
        {sortConfig ? `Sorted by ${ALL_COLUMNS.find(col => col.key === sortConfig.key)?.label}, ${sortConfig.direction === 'asc' ? 'ascending' : 'descending'}.` : 'Report order.'}
        {' '}{members.length} members. {visibleCols.size} of {ALL_COLUMNS.length} columns shown.
      </p>
      <details className="mb-3 rounded border border-base-content/10 bg-base-100">
        <summary className={`cursor-pointer min-h-11 p-3 text-sm ${tableControlFocus}`}>Attack metric definitions</summary>
        <div className="p-3 pt-0 text-sm space-y-2">
          <p>Inside counts war attacks. Valid Outside counts eligible outside attacks in a chain containing a war bonus hit; Invalid Outside counts other outside attacks. Rank (Min) shows the minimum share multiplier for that rank.</p>
          <p>Defensive Hospitalizations counts hospitalizations of our own faction members. Defensive Revives counts successful revives within our faction; Offensive Revives counts successful revives of targets outside our faction.</p>
          <p>Valid Score weights inside attacks × {WAR_CONFIG.weights.inside}, valid outside attacks × {WAR_CONFIG.weights.validOutside}, defensive revives × {WAR_CONFIG.weights.defensiveRevive}, offensive revives × {WAR_CONFIG.weights.offensiveRevive}, and defensive hospitalizations × {WAR_CONFIG.weights.defensiveHosp}. Earned Shares is the higher of the score-based tier multiplier and the rank minimum. Hits Fed counts incoming war attacks against the member.</p>
        </div>
      </details>

      {/* Desktop view */}
      <div className="hidden md:block overflow-x-auto">
        <table className="table table-sm table-zebra w-full">
          <caption className="sr-only">Member attacks and score. Activate a column button to sort.</caption>
          <thead>
            <tr>
              {ALL_COLUMNS.filter(col => visibleCols.has(col.key)).map(col => (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={sortConfig?.key === col.key ? (sortConfig.direction === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={`font-['Cinzel',serif] text-xs tracking-wider uppercase text-primary whitespace-nowrap ${col.key === 'member' ? 'text-left' : 'text-right'}`}
                >
                  <button type="button" onClick={() => requestSort(col.key)}
                    aria-label={`${col.label}: sort ${sortConfig?.key === col.key && sortConfig.direction === 'asc' ? 'descending' : 'ascending'}`}
                    className={`min-h-11 min-w-11 px-2 w-full cursor-pointer text-inherit uppercase tracking-inherit ${col.key === 'member' ? 'text-left' : 'text-right'} ${tableControlFocus}`}>
                    {col.label}
                    <span aria-hidden="true">{sortConfig?.key === col.key ? (sortConfig.direction === 'asc' ? ' ↑' : ' ↓') : ' ↕'}</span>
                  </button>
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
                    <th scope="row" className="text-left font-medium whitespace-nowrap">{m.member}</th>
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
