import { usePageReady } from '../../lib/use-page-ready';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DashboardData } from '../../lib/dashboard-types';
import { DashboardRequestError, fetchDashboard } from '../../lib/dashboard-client';
import { warControlsUrl } from '../../lib/war-controls-state';
import { DashboardStatus, dashboardUTC } from './DashboardStatus';
import './dashboard.css';
import { useSession } from '../../lib/client-session';

export default function Dashboard({ base = '/' }: { base?: string }) {
  const session = useSession();
  const [data, setData] = useState<DashboardData | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  usePageReady('dashboard', session.status !== 'loading' && !busy);
  const [now, setNow] = useState(Date.now);
  const controller = useRef<AbortController | null>(null);
  const href = (path: string) => warControlsUrl(base, path);
  const reconnect = `${href('/login')}?reauth=1&returnTo=${encodeURIComponent(href('/tools/dashboard'))}`;
  const refresh = useCallback(async () => {
    controller.current?.abort();
    const current = new AbortController(); controller.current = current;
    setBusy(true); setError('');
    try { const result = await fetchDashboard(base, fetch, current.signal); if (!current.signal.aborted) { setData(result); setDenied(false); } }
    catch (failure) {
      if (current.signal.aborted) return;
      const unauthenticated = failure instanceof DashboardRequestError && [401, 403].includes(failure.status);
      if (unauthenticated) { setData(null); setDenied(true); }
      else setData(previous => previous ? { ...previous, roster: { ...previous.roster,
        state: previous.roster.counts ? 'stale' : previous.roster.state } } : null);
      setError(failure instanceof Error ? failure.message : 'Dashboard unavailable. Please retry.');
    } finally { if (!current.signal.aborted) { setBusy(false); setNow(Date.now()); } }
  }, [base]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(timer); controller.current?.abort(); };
  }, []);
  useEffect(() => {
    controller.current?.abort(); setData(null); setError('');
    if (session.status === 'authenticated') { setDenied(false); void refresh(); }
    else {
      setBusy(session.status === 'loading'); setDenied(session.status === 'anonymous');
      if (session.status === 'anonymous') setError('Sign in again to view your dashboard.');
      if (session.status === 'unavailable') setError('Session could not be verified. Reconnect or reload to retry.');
    }
    return () => { controller.current?.abort(); };
  }, [session.status, session.user?.id, session.user?.factionId, session.user?.hasCredential, refresh]);
  const wait = Math.max(0, Math.ceil(((data?.roster.retryAt ?? 0) - now) / 1000));
  return <div className="dashboard" data-dashboard>
    <header className="dashboard-heading"><h1 className="header-title">Member dashboard</h1><p>Your faction status and next actions.</p></header>
    {error && <div className="theme-status dashboard-panel" role="alert"><p>{error}</p><a className="btn dashboard-action" href={reconnect}>Sign in / reconnect</a></div>}
    {!denied && <>
      <section className="theme-panel dashboard-panel" aria-labelledby="dashboard-faction-title">
        <h3 id="dashboard-faction-title">{data ? data.faction.name : busy ? 'Checking your membership…' : 'Faction status unavailable'}</h3>
        {data && <p className="dashboard-meta">Verified session faction #{data.faction.id}. Reports below belong to this faction; guides are shared across the family.</p>}
        <div className="theme-actions dashboard-actions"><button className="btn btn-primary dashboard-action" onClick={() => void refresh()} disabled={busy || wait > 0}>{busy ? 'Refreshing…' : 'Refresh dashboard'}</button>
          {data && <a className="btn dashboard-action" href={href('/roster')}>Open family roster</a>}</div>
        <p className="dashboard-meta">{wait > 0 ? `Next roster check available in ${wait}s.` : 'Refresh checks the current faction only.'}</p>
      </section>
      {data ? <DashboardStatus roster={data.roster} now={now} /> : busy ? <DashboardStatus roster={null} now={now} /> : <section className="theme-panel dashboard-panel"><h3>Roster unavailable</h3><p>Retry to load faction status.</p></section>}
      {data && <div className="dashboard-next">
        <section className="theme-panel dashboard-panel" aria-labelledby="dashboard-reports-title"><h3 id="dashboard-reports-title">War &amp; reports</h3>
          <p>Open faction war analysis or return to a saved report.</p><a className="btn btn-primary dashboard-action" href={href('/war')}>Open war reports</a>
          {data.library.state === 'unavailable' ? <p role="status">Saved reports unavailable. Retry the dashboard.</p> : data.library.reports.length === 0 ? <p>No saved reports for your faction yet.</p> : <ul className="dashboard-links">{data.library.reports.map(report => <li key={report.id}><a href={`${href('/war')}?reportId=${encodeURIComponent(report.id)}`} className="dashboard-link">{report.name}</a>{report.updatedAt !== null && <p className="dashboard-meta">Saved {dashboardUTC(report.updatedAt)}</p>}</li>)}</ul>}
          <p className="dashboard-meta">Source: faction saved reports, latest three. Active war and chain monitoring are not implemented on this dashboard.</p>
        </section>
        <section className="theme-panel dashboard-panel" aria-labelledby="dashboard-guides-title"><h3 id="dashboard-guides-title">Family guides</h3><p>Read the latest shared guides and search the library.</p>
          <a className="btn dashboard-action" href={href('/')}>Browse all guides</a>
          {data.library.state === 'unavailable' ? <p role="status">Guide suggestions unavailable. Open the library or retry.</p> : data.library.guides.length === 0 ? <p>No published guides yet.</p> : <ul className="dashboard-links">{data.library.guides.map(guide => <li key={guide.slug}><a href={href(`/guides/${encodeURIComponent(guide.slug)}`)} className="dashboard-link">{guide.title}</a><p className="dashboard-meta">Published {dashboardUTC(guide.updatedAt)}</p></li>)}</ul>}
          <p className="dashboard-meta">Source: shared guide library, latest three publications.</p>
        </section>
      </div>}
    </>}
    <details className="theme-panel dashboard-panel"><summary className="dashboard-action">Connection settings</summary><p>Reconnect after a missing, expired or changed Torn credential. Status requests use your signed-in server session.</p><a className="btn dashboard-action" href={reconnect}>Reconnect Torn</a></details>
  </div>;
}
