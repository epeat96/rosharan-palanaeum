import { Icon } from './ui/Icon';
import type { IconName } from './ui/icon-paths';
import { useState } from 'react';
import { ROSTER_FACTIONS } from '../lib/roster-state';
import { FactionRosterStatus, useFactionRoster } from '../lib/roster-view-state';

// ─── Types ────────────────────────────────────────────────────────────────────
interface MemberStatus {
  description: string;
  state: 'Okay' | 'Traveling' | 'Abroad' | 'Hospital' | 'Jail' | 'Federal' | 'Fallen';
  color: 'green' | 'blue' | 'red' | 'gray';
}

interface MemberLastAction {
  status: 'Online' | 'Idle' | 'Offline';
  relative: string;
  timestamp: number;
}

interface FactionMember {
  id: number;
  name: string;
  level: number;
  days_in_faction: number;
  position: string;
  status: MemberStatus;
  last_action: MemberLastAction;
  is_revivable: boolean;
  is_on_wall: boolean;
  is_in_oc: boolean;
  has_early_discharge: boolean;
  // injected client-side after fetch
  _factionName: string;
  _factionId: number;
}

// ─── Position sort order ──────────────────────────────────────────────────────
const POSITION_ORDER: Record<string, number> = {
  'Leadership':      0,  // Leader + Co-leader merged
  'Lord Commander':  1,
  'Commander':       2,
  'Knight':          3,
  'Squire':          4,
  'Knight of the Citadel': 5,
};

/** Map a raw Torn position to its display group heading. */
const groupLabel = (position: string): string =>
  position === 'Leader' || position === 'Co-leader' ? 'Leadership' : position;

const positionRank = (p: string) => POSITION_ORDER[groupLabel(p)] ?? 99;

// ─── Helpers ──────────────────────────────────────────────────────────────────
function statusDot(state: string) {
  const map: Record<string, { color: string; label: string }> = {
    Okay:      { color: 'var(--color-success)', label: 'Okay' },
    Traveling: { color: 'var(--color-secondary)', label: 'Traveling' },
    Abroad:    { color: 'var(--color-info)', label: 'Abroad' },
    Hospital:  { color: 'var(--color-error)', label: 'Hospital' },
    Jail:      { color: 'var(--color-warning)', label: 'Jail' },
    Federal:   { color: 'var(--color-error)', label: 'Federal' },
    Fallen:    { color: 'var(--theme-text-muted)', label: 'Fallen' },
  };
  return map[state] ?? { color: 'var(--theme-text-muted)', label: state };
}

function activityDot(status: string) {
  if (status === 'Online') return 'var(--color-success)';
  if (status === 'Idle')   return 'var(--color-warning)';
  return 'var(--theme-text-muted)';
}

function initials(name: string) {
  return name.slice(0, 2).toUpperCase();
}

// ─── Member Card ──────────────────────────────────────────────────────────────
function MemberCard({ member }: { member: FactionMember }) {
  const { color: stateColor } = statusDot(member.status.state);
  const actColor = activityDot(member.last_action.status);

  return (
    <div className="theme-panel-raised hover:border-primary/50 transition-colors">
      <div className="flex flex-col p-4 gap-2">
        {/* Avatar + name row */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative shrink-0">
            <div className="avatar placeholder">
              <div className="bg-neutral text-primary rounded-lg w-10 border-2 border-primary/50">
                <span className="text-sm font-bold font-cinzel">{initials(member.name)}</span>
              </div>
            </div>
            <div
              className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-base-300"
              style={{ background: actColor }}
              title={member.last_action.status}
            />
          </div>

          <div className="flex-1 min-w-0">
            <a
              href={`https://www.torn.com/profiles.php?XID=${member.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-sm text-base-content hover:text-primary block break-words"
            >
              {member.name}
            </a>
            <p className="text-xs text-base-content/50">{member.position}</p>
          </div>

          <span className="badge badge-sm badge-outline badge-primary font-cinzel shrink-0 max-w-full whitespace-normal h-auto min-h-5">
            Level {member.level}
          </span>
        </div>

        {/* Status badges */}
        <div className="flex flex-wrap gap-1.5">
          <span className="badge badge-sm" style={{ borderColor: stateColor, color: stateColor }}>
            {member.status.description.length > 28
              ? member.status.description.slice(0, 28) + '…'
              : member.status.description}
          </span>

          {(() => {
            const abbr = member._factionName.replace('Rosharan ', '');
            return (
              <span className="badge badge-sm badge-neutral font-cinzel tracking-wider text-xs">
                {abbr}
              </span>
            );
          })()}

          {member.is_in_oc && <span className="badge badge-sm badge-secondary">In organized crime</span>}
          {member.is_on_wall && <span className="badge badge-sm badge-warning">On Wall</span>}
        </div>

        {/* Footer row */}
        <div className="theme-actions justify-between text-xs theme-text-muted border-t border-base-content/10 pt-2 mt-1">
          <span>Last active: {member.last_action.relative}</span>
          <span>{member.days_in_faction} days in faction</span>
        </div>
      </div>
    </div>
  );
}

// ─── Sort / Filter controls ───────────────────────────────────────────────────
type SortKey = 'rank' | 'level' | 'name' | 'days' | 'activity';

function sortMembers(members: FactionMember[], key: SortKey): FactionMember[] {
  return [...members].sort((a, b) => {
    switch (key) {
      case 'rank':     return positionRank(a.position) - positionRank(b.position);
      case 'level':    return b.level - a.level;
      case 'name':     return a.name.localeCompare(b.name);
      case 'days':     return b.days_in_faction - a.days_in_faction;
      case 'activity': {
        const order: Record<string, number> = { Online: 0, Idle: 1, Offline: 2 };
        return (order[a.last_action.status] ?? 2) - (order[b.last_action.status] ?? 2);
      }
    }
  });
}


// ─── Main Roster Component ────────────────────────────────────────────────────
export default function RosterView() {
  const { store, factions, members, loading } = useFactionRoster<FactionMember>((member, faction) => ({
    ...member, _factionName: faction.name, _factionId: faction.id,
  }));
  const [sortKey, setSortKey] = useState<SortKey>('rank');
  const [search, setSearch] = useState('');
  const [factionFilter, setFactionFilter] = useState<number | null>(null);

  // ── Derived data ─────────────────────────────────────────────────────────
  const visibleMembers = factionFilter
    ? members.filter(m => m._factionId === factionFilter)
    : members;

  const filtered = sortMembers(
    visibleMembers.filter(m => m.name.toLowerCase().includes(search.toLowerCase())),
    sortKey,
  );

  const online = members.filter(m => m.last_action.status === 'Online').length;
  const inOc   = members.filter(m => m.is_in_oc).length;
  const okay   = members.filter(m => m.status.state === 'Okay').length;

  // Group by position for rank view — Leader & Co-leader share the 'Leadership' bucket
  const grouped = sortKey === 'rank'
    ? filtered.reduce<Record<string, FactionMember[]>>((acc, m) => {
        const key = groupLabel(m.position);
        acc[key] = acc[key] ?? [];
        acc[key].push(m);
        return acc;
      }, {})
    : null;

  const sortOptions: { key: SortKey; label: string }[] = [
    { key: 'rank',     label: 'Rank' },
    { key: 'level',    label: 'Level' },
    { key: 'activity', label: 'Activity' },
    { key: 'days',     label: 'Days in faction' },
    { key: 'name',     label: 'Name' },
  ];

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div>
      {/* ── Summary stats ── */}
      <div className="stats theme-panel-raised w-full mb-6">
        {[
          { label: 'Members', value: members.length, icon: 'users' },
          { label: 'Online',  value: online,         icon: 'bolt' },
          { label: 'In organized crime',   value: inOc,           icon: 'refresh' },
          { label: 'Okay',    value: okay,            icon: 'check' },
        ].map(({ label, value, icon }) => (
          <div key={label} className="stat place-items-center">
            <div className="stat-figure text-primary"><Icon name={icon as IconName} /></div>
            <div className="stat-title text-sm">{label}</div>
            <div className="stat-value text-primary text-2xl">{value}</div>
          </div>
        ))}
      </div>

      <FactionRosterStatus factions={factions} retry={ids => { void store.refresh(ids); }} />

      {/* ── Controls ── */}
      <div className="theme-actions roster-controls mb-6">
        <div className="theme-field roster-search-field">
        <label htmlFor="roster-search" className="text-sm font-semibold">Search members</label>
        <input
          type="text"
          className="input input-bordered input-sm flex-1 min-w-0 w-full sm:w-auto"
          placeholder="Search members…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          aria-label="Search members"
          id="roster-search"
        />
        </div>

        <div className="theme-field roster-faction-field">
        <label htmlFor="roster-faction-filter" className="text-sm font-semibold">Filter by faction</label>

        <select
          id="roster-faction-filter"
          aria-label="Filter by faction"
          className="select select-bordered select-sm"
          value={factionFilter ?? ''}
          onChange={e => setFactionFilter(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">All factions</option>
          {ROSTER_FACTIONS.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        </div>

        {/* Sort buttons */}
        <div className="flex gap-1.5 flex-wrap">
          {sortOptions.map(({ key, label }) => (
            <button
              key={key}
              id={`roster-sort-${key}`}
              onClick={() => setSortKey(key)}
              aria-pressed={sortKey === key}
              className={`btn btn-sm ${sortKey === key ? 'btn-primary' : 'btn-ghost'} font-cinzel text-xs`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Refresh */}
        <button
          id="roster-refresh-btn"
          onClick={() => { void store.refresh(); }}
          disabled={loading}
          className="btn btn-primary btn-sm"
        >
          <Icon name="refresh" /> {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {loading && members.length === 0 && (
        <p role="status" className="text-center font-cinzel text-sm text-base-content/60 py-8">Loading members…</p>
      )}

      {/* ── Grouped by rank ── */}
      {grouped && (
        <div className="flex flex-col gap-6">
          {Object.entries(grouped)
            .sort(([a], [b]) => positionRank(a) - positionRank(b))
            .map(([position, group]) => (
              <div key={position}>
                {/* Group heading */}
                <div className="theme-actions mb-3">
                  <h3 className="theme-section-title">
                    {position}
                  </h3>
                  <div className="flex-1 h-px bg-base-content/10" />
                  <span className="text-xs text-base-content/50 font-cinzel">
                    {group.length}
                  </span>
                </div>

                {/* Cards grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {group.map(m => <MemberCard key={m.id} member={m} />)}
                </div>
              </div>
            ))}
        </div>
      )}

      {/* ── Flat list (non-rank sorts) ── */}
      {!grouped && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map(m => <MemberCard key={m.id} member={m} />)}
        </div>
      )}

      {/* ── Empty search ── */}
      {!loading && filtered.length === 0 && members.length > 0 && (
        <p className="text-center text-base-content/60 italic py-8 text-sm">
          No members match "{search}"
        </p>
      )}
    </div>
  );
}
