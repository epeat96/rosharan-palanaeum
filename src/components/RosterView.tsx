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
    Traveling: { color: 'var(--gem-light)', label: 'Traveling' },
    Abroad:    { color: 'var(--gem-bright)', label: 'Abroad' },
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
    <div
      className="member-card animate-fade-in-up"
      style={{ borderRadius: '10px', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
    >
      {/* Avatar + name row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        {/* Avatar */}
        <div style={{ position: 'relative', flexShrink: 0 }}>
          <div
            className="member-avatar"
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: "'Cinzel', serif",
              fontWeight: 900,
              fontSize: '0.9rem',
              color: 'var(--gold-bright)',
              background: 'linear-gradient(135deg, var(--stone-light), var(--stone-mid))',
            }}
          >
            {initials(member.name)}
          </div>
          {/* Activity indicator (Online/Idle/Offline) */}
          <div style={{
            position: 'absolute',
            bottom: '-2px',
            right: '-2px',
            width: '10px',
            height: '10px',
            borderRadius: '50%',
            background: actColor,
            border: '2px solid var(--stone-dark)',
          }} title={member.last_action.status} />
        </div>

        {/* Name + position */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <a
            href={`https://www.torn.com/profiles.php?XID=${member.id}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              fontFamily: "'Cinzel', serif",
              fontWeight: 700,
              fontSize: '0.82rem',
              color: 'var(--parchment-bright)',
              textDecoration: 'none',
              display: 'block',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            onMouseEnter={e => (e.currentTarget.style.color = 'var(--gold-bright)')}
            onMouseLeave={e => (e.currentTarget.style.color = 'var(--parchment-bright)')}
          >
            {member.name}
          </a>
          <p style={{ fontSize: '0.68rem', color: 'var(--parchment-mid)', opacity: 0.7, marginTop: '1px' }}>
            {member.position}
          </p>
        </div>

        {/* Level badge */}
        <span style={{
          flexShrink: 0,
          fontFamily: "'Cinzel', serif",
          fontSize: '0.7rem',
          fontWeight: 700,
          color: 'var(--gold-mid)',
          background: 'rgba(92,61,30,0.3)',
          border: '1px solid var(--bronze-frame)',
          borderRadius: '4px',
          padding: '0.15rem 0.4rem',
        }}>
          Lv {member.level}
        </span>
      </div>

      {/* Status row */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.15rem' }}>
        {/* State badge */}
        <span style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.3rem',
          fontSize: '0.68rem',
          color: stateColor,
          background: `${stateColor}18`,
          border: `1px solid ${stateColor}44`,
          borderRadius: '4px',
          padding: '0.1rem 0.45rem',
        }}>
          <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: stateColor, flexShrink: 0 }} />
          {member.status.description.length > 28
            ? member.status.description.slice(0, 28) + '…'
            : member.status.description}
        </span>

        {/* Faction tag */}
        {(() => {
          const fc = FACTION_COLORS[member._factionId] ?? { bg: 'rgba(92,61,30,0.1)', border: 'var(--bronze-frame)', text: 'var(--parchment-mid)' };
          // Abbreviate faction name
          const abbr = member._factionName.replace('Rosharan ', '');
          return (
            <span style={{
              fontSize: '0.62rem',
              color: fc.text,
              background: fc.bg,
              border: `1px solid ${fc.border}`,
              borderRadius: '4px',
              padding: '0.1rem 0.45rem',
              fontFamily: "'Cinzel', serif",
              letterSpacing: '0.04em',
            }}>
              {abbr}
            </span>
          );
        })()}

        {/* In OC badge */}
        {member.is_in_oc && (
          <span style={{
            fontSize: '0.65rem',
            color: 'var(--gem-light)',
            background: 'rgba(42,139,139,0.15)',
            border: '1px solid var(--gem-deep)',
            borderRadius: '4px',
            padding: '0.1rem 0.45rem',
          }}>
            In OC
          </span>
        )}

        {/* On wall badge */}
        {member.is_on_wall && (
          <span style={{
            fontSize: '0.65rem',
            color: '#ff9800',
            background: 'rgba(255,152,0,0.12)',
            border: '1px solid rgba(255,152,0,0.3)',
            borderRadius: '4px',
            padding: '0.1rem 0.45rem',
          }}>
            On Wall
          </span>
        )}
      </div>

      {/* Last action + days in faction */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        fontSize: '0.65rem',
        color: 'var(--parchment-mid)',
        opacity: 0.55,
        borderTop: '1px solid rgba(92,61,30,0.2)',
        paddingTop: '0.4rem',
        marginTop: '0.1rem',
      }}>
        <span>Last: {member.last_action.relative}</span>
        <span>{member.days_in_faction}d in faction</span>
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

// Faction tag colours
const FACTION_COLORS: Record<number, { bg: string; border: string; text: string }> = {
  55523: { bg: 'rgba(201,168,76,0.12)',  border: 'var(--gold-deep)',  text: 'var(--gold-bright)' },
  53765: { bg: 'rgba(42,139,139,0.12)',  border: 'var(--gem-mid)',    text: 'var(--gem-light)'   },
  56416: { bg: 'rgba(139,26,26,0.12)',   border: 'var(--crimson)',    text: '#ff9999'             },
};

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
              'Authorization': `ApiKey ${key}`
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
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', marginBottom: '1.5rem' }}>
          {[
            { label: 'Members',  value: members.length, icon: '👥' },
            { label: 'Online',   value: online,         icon: '🟢' },
            { label: 'In OC',    value: inOc,           icon: '🔄' },
            { label: 'Okay',     value: okay,           icon: '✅' },
          ].map(({ label, value, icon }) => (
            <div
              key={label}
              className="stat-card animate-fade-in-up"
              style={{ borderRadius: '8px', padding: '0.75rem', textAlign: 'center' }}
            >
              <div style={{ fontSize: '1.25rem', marginBottom: '0.25rem' }}>{icon}</div>
              <div style={{ fontFamily: "'Cinzel', serif", fontSize: '1.2rem', fontWeight: 700, color: 'var(--gold-shine)' }}>
                {value}
              </div>
              <div style={{ fontSize: '0.65rem', color: 'var(--parchment-mid)', opacity: 0.6, letterSpacing: '0.08em', fontFamily: "'Cinzel', serif" }}>
                {label}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Controls ── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem', alignItems: 'center' }}>
        {/* Search */}
        <input
          type="text"
          className="parchment-input"
          placeholder="Search members…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ flex: '1', minWidth: '160px', padding: '0.45rem 0.75rem', borderRadius: '6px', fontSize: '0.85rem' }}
          aria-label="Search members"
          id="roster-search"
        />

        {/* Sort buttons */}
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {sortOptions.map(({ key, label }) => (
            <button
              key={key}
              id={`roster-sort-${key}`}
              onClick={() => setSortKey(key)}
              style={{
                padding: '0.4rem 0.75rem',
                borderRadius: '6px',
                fontSize: '0.68rem',
                fontFamily: "'Cinzel', serif",
                letterSpacing: '0.06em',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                background: sortKey === key
                  ? 'linear-gradient(135deg, var(--gold-mid), var(--gold-bright))'
                  : 'transparent',
                color: sortKey === key ? 'var(--ink-dark)' : 'var(--parchment-mid)',
                border: sortKey === key
                  ? '1px solid var(--gold-deep)'
                  : '1px solid var(--bronze-frame)',
              }}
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
          className="btn-gold"
          style={{ padding: '0.4rem 0.9rem', borderRadius: '6px', fontSize: '0.68rem', opacity: loading ? 0.5 : 1, cursor: loading ? 'wait' : 'pointer' }}
        >
          {loading ? '⌛' : '↻'} Refresh
        </button>
      </div>

      {/* Last fetched timestamp */}
      {lastFetched && (
        <p style={{ fontSize: '0.65rem', color: 'var(--parchment-mid)', opacity: 0.45, marginBottom: '1rem', fontStyle: 'italic' }}>
          Last updated: {lastFetched.toLocaleTimeString()}
        </p>
      )}

      {/* ── Loading ── */}
      {loading && (
        <div style={{ textAlign: 'center', padding: '3rem 0' }}>
          <div style={{
            width: '36px',
            height: '36px',
            border: '2px solid var(--bronze-frame)',
            borderTopColor: 'var(--gold-bright)',
            borderRadius: '50%',
            animation: 'spin 0.8s linear infinite',
            margin: '0 auto 1rem',
          }} />
          <p style={{ fontFamily: "'Cinzel', serif", fontSize: '0.75rem', color: 'var(--parchment-mid)', letterSpacing: '0.1em' }}>
            Consulting the roster…
          </p>
        </div>
      )}

      {/* ── Error ── */}
      {error && !loading && (
        <div style={{
          background: 'rgba(139,26,26,0.15)',
          border: '1px solid var(--crimson)',
          borderRadius: '10px',
          padding: '1.5rem',
          textAlign: 'center',
        }}>
          <p style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>⚠️</p>
          <p style={{ fontFamily: "'Cinzel', serif", fontSize: '0.75rem', color: '#ff6b6b', marginBottom: '0.5rem' }}>Error</p>
          <p style={{ fontSize: '0.85rem', color: 'var(--parchment-mid)' }}>{error}</p>
          <button onClick={fetchRoster} className="btn-gold" style={{ marginTop: '1rem', padding: '0.4rem 1.25rem', borderRadius: '6px', fontSize: '0.7rem' }}>
            Retry
          </button>
        </div>
      )}

      {/* ── Grouped by rank ── */}
      {!loading && !error && grouped && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {Object.entries(grouped)
            .sort(([a], [b]) => positionRank(a) - positionRank(b))
            .map(([position, group]) => (
              <div key={position}>
                {/* Group heading */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  marginBottom: '0.75rem',
                }}>
                  <h3 style={{
                    fontFamily: "'Cinzel', serif",
                    fontSize: '0.75rem',
                    letterSpacing: '0.15em',
                    textTransform: 'uppercase',
                    color: 'var(--gold-bright)',
                    whiteSpace: 'nowrap',
                  }}>
                    {position}
                  </h3>
                  <div style={{ flex: 1, height: '1px', background: 'linear-gradient(90deg, var(--bronze-frame), transparent)' }} />
                  <span style={{
                    fontSize: '0.65rem',
                    color: 'var(--parchment-mid)',
                    opacity: 0.5,
                    fontFamily: "'Cinzel', serif",
                  }}>
                    {group.length}
                  </span>
                </div>

                {/* Cards grid */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '0.75rem' }}>
                  {group.map(m => <MemberCard key={m.id} member={m} />)}
                </div>
              </div>
            ))}
        </div>
      )}

      {/* ── Flat list (non-rank sorts) ── */}
      {!loading && !error && !grouped && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '0.75rem' }}>
          {filtered.map(m => <MemberCard key={m.id} member={m} />)}
        </div>
      )}

      {/* ── Empty search ── */}
      {!loading && !error && filtered.length === 0 && (
        <p style={{ textAlign: 'center', color: 'var(--parchment-mid)', fontStyle: 'italic', padding: '2rem 0', fontSize: '0.85rem' }}>
          No members match "{search}"
        </p>
      )}

      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
