import { useState, useEffect } from 'react';

// ─── Rosharan family factions ─────────────────────────────────────────────────
const FACTIONS: { id: number; name: string }[] = [
  { id: 55523, name: 'Rosharan Alliance' },
  { id: 53765, name: 'Rosharan Vanguard' },
  { id: 56416, name: 'Rosharan Citadel'  },
];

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
    Okay:      { color: '#4caf50', label: 'Okay' },
    Traveling: { color: '#2a8b8b', label: 'Traveling' },
    Abroad:    { color: '#4fb3c8', label: 'Abroad' },
    Hospital:  { color: '#ff6b6b', label: 'Hospital' },
    Jail:      { color: '#ff9800', label: 'Jail' },
    Federal:   { color: '#e91e63', label: 'Federal' },
    Fallen:    { color: '#888', label: 'Fallen' },
  };
  return map[state] ?? { color: '#888', label: state };
}

function activityDot(status: string) {
  if (status === 'Online') return '#4caf50';
  if (status === 'Idle')   return '#ff9800';
  return '#555';
}

function initials(name: string) {
  return name.slice(0, 2).toUpperCase();
}

// ─── Member Card ──────────────────────────────────────────────────────────────
function MemberCard({ member }: { member: FactionMember }) {
  const { color: stateColor, label: stateLabel } = statusDot(member.status.state);
  const actColor = activityDot(member.last_action.status);

  return (
    <div className="card bg-base-300 border border-base-content/10 shadow-md hover:border-primary/50 transition-all">
      <div className="card-body p-4 gap-2">
        {/* Avatar + name row */}
        <div className="flex items-center gap-3">
          <div className="relative shrink-0">
            <div className="avatar placeholder">
              <div className="bg-neutral text-primary rounded-lg w-10 border-2 border-primary/50">
                <span className="text-sm font-bold font-['Cinzel',serif]">{initials(member.name)}</span>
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
              className="font-['Cinzel',serif] font-bold text-sm text-base-content hover:text-primary block truncate"
            >
              {member.name}
            </a>
            <p className="text-xs text-base-content/50">{member.position}</p>
          </div>

          <span className="badge badge-sm badge-outline badge-primary font-['Cinzel',serif]">
            Lv {member.level}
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
              <span className="badge badge-sm badge-neutral font-['Cinzel',serif] tracking-wider text-[0.65rem]">
                {abbr}
              </span>
            );
          })()}

          {member.is_in_oc && <span className="badge badge-sm badge-secondary">In OC</span>}
          {member.is_on_wall && <span className="badge badge-sm badge-warning">On Wall</span>}
        </div>

        {/* Footer row */}
        <div className="flex justify-between text-xs text-base-content/40 border-t border-base-content/10 pt-2 mt-1">
          <span>Last: {member.last_action.relative}</span>
          <span>{member.days_in_faction}d in faction</span>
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
  const [members, setMembers] = useState<FactionMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]   = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('rank');
  const [search, setSearch]   = useState('');
  const [factionFilter, setFactionFilter] = useState<number | null>(null);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);
  const [fetchErrors, setFetchErrors] = useState<string[]>([]);

  const fetchRoster = async () => {
    setLoading(true);
    setError(null);
    setFetchErrors([]);
    try {
      const key = localStorage.getItem('rosharan_torn_api_key');
      if (!key) {
        setError('No API key found. Please complete authentication.');
        setLoading(false);
        return;
      }

      // Fetch all three factions in parallel
      const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;
      const results = await Promise.allSettled(
        FACTIONS.map(f =>
          fetch(`${base}/api/torn/faction/${f.id}/members`, {
            headers: {
              'X-Torn-ApiKey': key
            },
            credentials: 'same-origin'
          })
            .then(r => r.json())
            .then(data => ({ faction: f, data }))
        )
      );

      const allMembers: FactionMember[] = [];
      const errors: string[] = [];

      for (const result of results) {
        if (result.status === 'rejected') {
          errors.push('Network error fetching a faction.');
          continue;
        }
        const { faction, data } = result.value;
        if (data.error) {
          errors.push(`${faction.name}: ${data.error.error}`);
          continue;
        }
        const tagged = (data.members ?? []).map((m: Omit<FactionMember, '_factionName' | '_factionId'>) => ({
          ...m,
          _factionName: faction.name,
          _factionId:   faction.id,
        }));
        allMembers.push(...tagged);
      }

      if (allMembers.length === 0 && errors.length > 0) {
        setError(errors.join(' | '));
      } else {
        setMembers(allMembers);
        setFetchErrors(errors);
        setLastFetched(new Date());
      }
    } catch {
      setError('Failed to reach api.torn.com. Check your connection.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchRoster(); }, []);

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
    { key: 'rank',     label: '⚔️ Rank' },
    { key: 'level',    label: '📊 Level' },
    { key: 'activity', label: '🟢 Activity' },
    { key: 'days',     label: '📅 Seniority' },
    { key: 'name',     label: '🔤 Name' },
  ];

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div>
      {/* ── Summary stats ── */}
      {!loading && !error && (
        <div className="stats stats-vertical sm:stats-horizontal shadow-xl w-full mb-6 bg-base-300">
          {[
            { label: 'Members', value: members.length, icon: '👥' },
            { label: 'Online',  value: online,         icon: '🟢' },
            { label: 'In OC',   value: inOc,           icon: '🔄' },
            { label: 'Okay',    value: okay,            icon: '✅' },
          ].map(({ label, value, icon }) => (
            <div key={label} className="stat place-items-center">
              <div className="stat-figure text-xl">{icon}</div>
              <div className="stat-title font-['Cinzel',serif] text-xs">{label}</div>
              <div className="stat-value text-primary text-2xl">{value}</div>
            </div>
          ))}
        </div>
      )}

      {/* ── Controls ── */}
      <div className="flex flex-wrap gap-3 mb-5 items-center">
        {/* Search */}
        <input
          type="text"
          className="input input-bordered input-sm flex-1 min-w-40"
          placeholder="Search members…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          aria-label="Search members"
          id="roster-search"
        />

        {/* Sort buttons */}
        <div className="flex gap-1.5 flex-wrap">
          {sortOptions.map(({ key, label }) => (
            <button
              key={key}
              id={`roster-sort-${key}`}
              onClick={() => setSortKey(key)}
              className={`btn btn-sm ${sortKey === key ? 'btn-primary' : 'btn-ghost'} font-['Cinzel',serif] text-xs`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Refresh */}
        <button
          id="roster-refresh-btn"
          onClick={fetchRoster}
          disabled={loading}
          className="btn btn-primary btn-sm"
        >
          {loading ? '⌛' : '↻'} Refresh
        </button>
      </div>

      {/* Last fetched timestamp */}
      {lastFetched && (
        <p className="text-xs text-base-content/50 italic mb-4">
          Last updated: {lastFetched.toLocaleTimeString()}
        </p>
      )}

      {/* ── Loading ── */}
      {loading && (
        <div className="flex flex-col items-center py-12 gap-4">
          <span className="loading loading-spinner loading-lg text-primary"></span>
          <p className="font-['Cinzel',serif] text-sm text-base-content/60 tracking-widest">Consulting the roster…</p>
        </div>
      )}

      {/* ── Error ── */}
      {error && !loading && (
        <div className="alert alert-error flex flex-col items-center text-center gap-2">
          <span className="text-2xl">⚠️</span>
          <p>{error}</p>
          <button onClick={fetchRoster} className="btn btn-sm btn-primary mt-2">Retry</button>
        </div>
      )}

      {/* ── Grouped by rank ── */}
      {!loading && !error && grouped && (
        <div className="flex flex-col gap-6">
          {Object.entries(grouped)
            .sort(([a], [b]) => positionRank(a) - positionRank(b))
            .map(([position, group]) => (
              <div key={position}>
                {/* Group heading */}
                <div className="flex items-center gap-3 mb-3">
                  <h3 className="font-['Cinzel',serif] text-xs tracking-widest uppercase text-primary whitespace-nowrap">
                    {position}
                  </h3>
                  <div className="flex-1 h-px bg-base-content/10" />
                  <span className="text-xs text-base-content/50 font-['Cinzel',serif]">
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
      {!loading && !error && !grouped && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map(m => <MemberCard key={m.id} member={m} />)}
        </div>
      )}

      {/* ── Empty search ── */}
      {!loading && !error && filtered.length === 0 && (
        <p className="text-center text-base-content/60 italic py-8 text-sm">
          No members match "{search}"
        </p>
      )}
    </div>
  );
}
