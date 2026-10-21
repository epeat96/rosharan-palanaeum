import type { DashboardRoster } from '../../lib/dashboard-types';
import { dashboardRosterView } from '../../lib/dashboard-client';

export function dashboardUTC(value: number) { return `${new Date(value).toISOString().slice(0, 19).replace('T', ' ')} UTC`; }
export function DashboardStatus({ roster, now }: { roster: DashboardRoster | null; now: number }) {
  const view = roster && dashboardRosterView(roster, now);
  const state = view?.state;
  const label = !view ? 'Loading roster' : { fresh: 'Fresh snapshot', stale: 'Stale snapshot', permission: 'Permission required', reconnect: 'Reconnect Torn', unavailable: 'Unavailable' }[state!];
  const detail = !view ? 'Checking your faction roster…' : {
    fresh: 'Counts reflect the latest successful roster read.', stale: 'These are older counts. Refresh to check for changes.',
    permission: 'Your Torn key cannot read this roster. Check faction membership and roster access, then reconnect.',
    reconnect: 'Your session has no usable Torn credential. Reconnect to load roster status.',
    unavailable: 'Roster status could not be checked. Retry shortly; report and guide actions remain available.',
  }[state!];
  return <section className="theme-panel dashboard-panel" aria-labelledby="dashboard-roster-title" aria-busy={!view}>
    <h3 id="dashboard-roster-title">Faction roster health</h3>
    <div className="theme-status dashboard-status" role="status" aria-live="polite"><strong>{label}</strong><p>{detail}</p></div>
    {view?.counts && <dl className="dashboard-counts">
      {([['Members', view.counts.members], ['Online', view.counts.online], ['In hospital', view.counts.hospitalized]] as const).map(([label, count]) =>
        <div key={label}><dt>{label}</dt><dd>{count.toLocaleString()}</dd></div>)}
    </dl>}
    {view && <p className="dashboard-meta">Source: {view.source}. {view.updatedAt !== null && <>Last successful read: <time dateTime={new Date(view.updatedAt).toISOString()}>{dashboardUTC(view.updatedAt)}</time>.</>}</p>}
    <p className="dashboard-meta">Snapshots cache for one minute; older counts are labelled stale and hidden after 15 minutes. Online and hospital counts use Torn member status.</p>
  </section>;
}
