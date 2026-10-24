import type { DashboardRoster } from '../../lib/dashboard-types';
import { dashboardRosterView } from '../../lib/dashboard-client';

export function dashboardUTC(value: number) { return `${new Date(value).toISOString().slice(0, 19).replace('T', ' ')} TCT`; }
export function DashboardStatus({ roster, now }: { roster: DashboardRoster | null; now: number }) {
  const view = roster && dashboardRosterView(roster, now);
  const state = view?.state;
  const label = !view ? 'Loading roster' : { fresh: 'Up to date', stale: 'Needs refresh', permission: 'Permission required', reconnect: 'Reconnect Torn', unavailable: 'Unavailable' }[state!];
  const detail = !view ? 'Checking your faction roster…' : {
    fresh: 'The latest member counts are shown.', stale: 'These counts may be old. Refresh to check for changes.',
    permission: 'Your Torn key cannot read this roster. Check your faction and key permissions, then sign in again.',
    reconnect: 'Sign in again with a Torn key to load member counts.',
    unavailable: 'Cannot load member counts. Try again soon.',
  }[state!];
  return <section className="theme-panel dashboard-panel" aria-labelledby="dashboard-roster-title" aria-busy={!view}>
    <h3 id="dashboard-roster-title">Faction members</h3>
    <div className="theme-status dashboard-status" role="status" aria-live="polite"><strong>{label}</strong><p>{detail}</p></div>
    {view?.counts && <dl className="dashboard-counts">
      {([['Members', view.counts.members], ['Online', view.counts.online], ['In hospital', view.counts.hospitalized]] as const).map(([label, count]) =>
        <div key={label}><dt>{label}</dt><dd>{count.toLocaleString()}</dd></div>)}
    </dl>}
    {view?.updatedAt !== null && view?.updatedAt !== undefined && <p className="dashboard-meta">Updated <time dateTime={new Date(view.updatedAt).toISOString()}>{dashboardUTC(view.updatedAt)}</time></p>}
  </section>;
}
