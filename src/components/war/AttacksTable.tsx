import React, { useState, useMemo } from 'react';
import type { MemberAttackMetrics } from './types';
import { WAR_CONFIG } from '../../lib/warConfig';

interface AttacksTableProps {
  members: MemberAttackMetrics[];
  onExportCsv: () => void;
}

const TIER_COLORS: Record<string, string> = {
  '2.0x': '#86efac',
  '1.5x': '#6ee7b7',
  '1.25x': '#93c5fd',
  '1.0x': 'var(--parchment-bright)',
  '0.75x': '#fcd34d',
  '0.5x': '#f87171',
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

type ColumnKey = typeof ALL_COLUMNS[number]['key'];

export default function AttacksTable({ members, onExportCsv }: AttacksTableProps) {
  const [sortConfig, setSortConfig] = useState<{ key: keyof MemberAttackMetrics, direction: 'asc' | 'desc' } | null>(null);
  const [visibleCols, setVisibleCols] = useState<Set<string>>(() => {
    return new Set(ALL_COLUMNS.filter(c => c.defaultVisible).map(c => c.key));
  });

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
    <div className="stat-card rounded-lg p-4">
      <div className="flex justify-between items-center mb-4">
        <h3 style={{ fontFamily: "'Cinzel', serif", fontSize: '1rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--gold-bright)' }}>
          ⚔️ Member Attacks &amp; Score
        </h3>
        <div className="flex items-center gap-4">
          <div className="flex gap-2 text-xs flex-wrap max-w-lg justify-end">
            {ALL_COLUMNS.map(col => (
              <label key={col.key} className="flex items-center gap-1 cursor-pointer opacity-80 hover:opacity-100">
                <input 
                  type="checkbox" 
                  checked={visibleCols.has(col.key)} 
                  onChange={() => toggleColumn(col.key)} 
                  className="cursor-pointer"
                />
                <span>{col.label}</span>
              </label>
            ))}
          </div>
          <button
            onClick={onExportCsv}
            className="btn-gold px-3 py-1.5 rounded flex items-center gap-2 transition-all shadow-sm shrink-0"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            <span className="text-xs font-medium uppercase tracking-wider">Export CSV</span>
          </button>
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
          <thead>
            <tr>
              {ALL_COLUMNS.filter(col => visibleCols.has(col.key)).map(col => (
                <th key={col.key} onClick={() => requestSort(col.key as keyof MemberAttackMetrics)} style={{
                  fontFamily: "'Cinzel', serif",
                  fontSize: '0.68rem',
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  color: 'var(--gold-bright)',
                  borderBottom: '2px solid var(--bronze-frame)',
                  padding: '0.5rem 0.75rem',
                  textAlign: col.key === 'member' ? 'left' : 'right',
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  userSelect: 'none'
                }}>
                  {col.label}
                  {sortConfig?.key === col.key ? (sortConfig.direction === 'asc' ? ' ↑' : ' ↓') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortedMembers.map((m, i) => {
              const rankFloor = WAR_CONFIG.rankFloors[m.rank];
              const floorDisplay = rankFloor !== undefined ? `(${rankFloor})` : '(0)';
              return (
                <tr key={i} style={{ borderBottom: '1px solid rgba(92,61,30,0.2)' }}>
                  {visibleCols.has('member') && <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'left', whiteSpace: 'nowrap' }}>{m.member}</td>}
                  {visibleCols.has('rank') && (
                    <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {m.rank} <span style={{ opacity: 0.6, fontSize: '0.9em' }}>{floorDisplay}</span>
                    </td>
                  )}
                  {visibleCols.has('inside') && <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.inside}</td>}
                  {visibleCols.has('validOutside') && <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.validOutside}</td>}
                  {visibleCols.has('invalidOutside') && <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.invalidOutside}</td>}
                  {visibleCols.has('defensiveHosps') && <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.defensiveHosps}</td>}
                  {visibleCols.has('defensiveRevives') && <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.defensiveRevives}</td>}
                  {visibleCols.has('offensiveRevives') && <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.offensiveRevives}</td>}
                  {visibleCols.has('validScore') && <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.validScore.toFixed(1)}</td>}
                  {visibleCols.has('effectiveShares') && <td style={{ padding: '0.5rem 0.75rem', color: TIER_COLORS[m.shareTier] || 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 'bold' }}>{m.effectiveShares.toFixed(2)}x</td>}
                  {visibleCols.has('losses') && (
                    <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {m.losses === 0 ? '—' : <span style={{ color: 'var(--red-alert, #f87171)' }}>{m.losses}</span>}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
