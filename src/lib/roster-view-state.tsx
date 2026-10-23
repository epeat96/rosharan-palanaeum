import { usePageReady } from './use-page-ready';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { fetchFactionMembers } from './roster-client';
import { FactionRosterStore, ROSTER_FACTIONS, type FactionSnapshot, type RosterFaction } from './roster-state';

export function useFactionRoster<T>(tag: (member: T, faction: RosterFaction) => T) {
  const [store] = useState(() => new FactionRosterStore<T>(ROSTER_FACTIONS, async faction => {
    const members = await fetchFactionMembers<T>(faction, import.meta.env.BASE_URL, null);
    return members.map(member => tag(member, faction));
  }));
  const factions = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [initialSettled, setInitialSettled] = useState(false);
  usePageReady('roster', initialSettled);
  useEffect(() => {
    let current = true;
    // FactionRosterStore starts independent factions in Promise.all and retains
    // each failure as a retryable status; wait for the whole initial batch.
    void store.refresh().finally(() => { if (current) setInitialSettled(true); });
    return () => { current = false; };
  }, [store]);
  return { store, factions, members: factions.flatMap(f => f.members), loading: factions.some(f => f.loading) };
}

export function FactionRosterStatus<T>({ factions, retry, disabled = false }: {
  factions: FactionSnapshot<T>[];
  retry: (ids: number[]) => void;
  disabled?: boolean;
}) {
  const incomplete = factions.some(f => !f.updatedAt);
  const stale = factions.some(f => f.error && f.updatedAt);
  const loading = factions.some(f => f.loading);
  const failed = factions.filter(f => f.error);
  return (
    <div className="mb-5 space-y-3">
      <p role="status" className="text-sm text-base-content/70">
        {incomplete ? 'Counts are incomplete: some faction rosters are unavailable.'
          : stale ? 'Counts include stale rosters: some factions could not refresh.'
          : loading ? 'Refreshing: counts show the last known rosters.' : 'Counts reflect the last successful roster for each faction.'}
      </p>
      <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2" aria-label="Faction roster status">
        {factions.map(f => (
          <li key={f.id} className={`rounded-lg border p-3 text-xs ${f.error ? 'border-warning/50 bg-base-200' : 'border-base-content/10 bg-base-300'}`} aria-busy={f.loading}>
            <p className="font-cinzel text-primary mb-1">{f.name}</p>
            <p>{f.members.length} known members · {f.loading ? (f.updatedAt ? 'Refreshing' : 'Loading') : f.error ? (f.updatedAt ? 'Stale' : 'Unavailable') : f.updatedAt ? 'Loaded' : 'Waiting'}</p>
            <p className="text-base-content/70 mt-1">
              {f.updatedAt ? <>Last successful fetch: <time dateTime={f.updatedAt.toISOString()}>{f.updatedAt.toLocaleString()}</time></> : 'No successful fetch yet.'}
            </p>
            {f.error && <p className="text-warning mt-2" role="alert">{f.error}</p>}
            {f.error && <button type="button" disabled={disabled || f.loading} onClick={() => retry([f.id])} className="btn btn-sm btn-outline mt-2" aria-label={`Retry ${f.name} roster`}>Retry faction</button>}
          </li>
        ))}
      </ul>
      {failed.length > 1 && <button type="button" className="btn btn-sm btn-outline" disabled={disabled || loading} onClick={() => retry(failed.map(f => f.id))}>Retry failed factions</button>}
    </div>
  );
}
