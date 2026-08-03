import React, { useState, useMemo } from 'react';
import type { MemberAttackMetrics } from './types';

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

export default function AttacksTable({ members, onExportCsv }: AttacksTableProps) {
  const [sortConfig, setSortConfig] = useState<{ key: keyof MemberAttackMetrics, direction: 'asc' | 'desc' } | null>(null);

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
        <button
          onClick={onExportCsv}
          className="btn-gold px-3 py-1.5 rounded flex items-center gap-2 transition-all shadow-sm"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          <span className="text-xs font-medium uppercase tracking-wider">Export CSV</span>
        </button>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
          <thead>
            <tr>
              {[
                { key: 'member', label: 'Member' },
                { key: 'rank', label: 'Rank' },
                { key: 'total', label: 'Overall Total' },
                { key: 'inside', label: 'Inside' },
                { key: 'validOutside', label: 'Valid Outside' },
                { key: 'invalidOutside', label: 'Invalid Outside' },
                { key: 'defensiveHosps', label: 'Def. Hosps' },
                { key: 'defensiveRevives', label: 'Def. Revives' },
                { key: 'offensiveRevives', label: 'Off. Revives' },
                { key: 'validScore', label: 'Valid Score' },
                { key: 'shareTier', label: 'Share Tier' },
                { key: 'effectiveShares', label: 'Eff. Shares' },
                { key: 'losses', label: 'Hits Fed' },
              ].map(col => (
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
            {sortedMembers.map((m, i) => (
              <tr key={i} style={{ borderBottom: '1px solid rgba(92,61,30,0.2)' }}>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'left', whiteSpace: 'nowrap' }}>{m.member}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.rank}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.total}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.inside}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.validOutside}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.invalidOutside}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.defensiveHosps}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.defensiveRevives}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.offensiveRevives}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.validScore.toFixed(1)}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: TIER_COLORS[m.shareTier] || 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.shareTier}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>{m.effectiveShares.toFixed(2)}x</td>
                <td style={{ padding: '0.5rem 0.75rem', color: 'var(--parchment-bright)', textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {m.losses === 0 ? '—' : <span style={{ color: 'var(--red-alert, #f87171)' }}>{m.losses}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
