import { useState, useCallback, useEffect } from 'react';
import { apiFetch } from '../lib/api-client';
import type { ReportData } from './war/types';
import { WarReportSummary } from './war/WarReportSummary';
import {
  MAX_WAR_CONTROLS_DAYS, warControlsUrl, parseWarControlsUTC, validateWarControlsRange,
  formatWarControlsUTC, warControlsPreset, readWarControlsSource,
  type WarControlsSource, type WarControlsOutcome,
} from '../lib/war-controls-state';

type JobStatus = 'idle' | 'running' | 'done' | 'error';

// ── Styled Table ─────────────────────────────────────────────────────────────

function DataTable({ columns, rows }: { columns: { key: string; label: string }[]; rows: Record<string, unknown>[] }) {
  return (
    <>
      {/* Desktop: daisyUI table */}
      <div className="overflow-x-auto hidden md:block">
        <table className="table table-sm table-zebra">
          <thead>
            <tr className="text-primary font-cinzel">
              {columns.map(col => (
                <th key={col.key} className={col.key === 'member' || col.key === 'attacker_name' || col.key === 'reviver_name' ? 'text-left' : 'text-right'}>
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="hover border-base-content/10">
                {columns.map(col => (
                  <td key={col.key} className={col.key === 'member' || col.key === 'attacker_name' || col.key === 'reviver_name' ? 'text-left' : 'text-right'}>
                    {String(row[col.key] ?? '')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile: stacked cards */}
      <div className="flex flex-col gap-3 md:hidden">
        {rows.map((row, i) => (
          <div key={i} className="card bg-base-300 border border-base-content/10 p-3">
            {columns.map(col => (
              <div key={col.key} className="flex justify-between text-sm py-0.5">
                <span className="text-primary/70 font-cinzel text-xs uppercase tracking-wider">{col.label}</span>
                <span className="text-right">{String(row[col.key] ?? '')}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

// ── Main Component ───────────────────────────────────────────────────────────

export default function WarReport() {
  const base = import.meta.env.BASE_URL;

  // Defaults and presets use UTC calendar days, including today.
  const initialRange = warControlsPreset(7);
  const [startDate, setStartDate] = useState(initialRange.startDate);
  const [startTime, setStartTime] = useState(initialRange.startTime);
  const [endDate, setEndDate] = useState(initialRange.endDate);
  const [endTime, setEndTime] = useState(initialRange.endTime);

  const [warId, setWarId] = useState('');
  const [warResult, setWarResult] = useState<WarControlsOutcome>('unknown');
  const [reportSource, setReportSource] = useState<WarControlsSource | null>(null);
  const usingWarId = Boolean(warId.trim());
  const rangeError = usingWarId
    ? (/^[1-9]\d*$/.test(warId.trim()) && Number.isSafeInteger(Number(warId.trim())) ? null : 'War ID must be a positive whole number.')
    : validateWarControlsRange(parseWarControlsUTC(startDate, startTime), parseWarControlsUTC(endDate, endTime), MAX_WAR_CONTROLS_DAYS);

  const applyPreset = (days: number) => {
    const range = warControlsPreset(days);
    setWarId('');
    setStartDate(range.startDate);
    setStartTime(range.startTime);
    setEndDate(range.endDate);
    setEndTime(range.endTime);
  };

  // Status
  const [attackStatus, setAttackStatus] = useState<JobStatus>('idle');
  const [reviveStatus, setReviveStatus] = useState<JobStatus>('idle');
  const [clearStatus, setClearStatus] = useState<JobStatus>('idle');
  const [statusMsg, setStatusMsg] = useState('');

  // Report data
  const [report, setReport] = useState<ReportData | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [viewMode, setViewMode] = useState<'summary' | 'raw'>('summary');
  const [rawSearch, setRawSearch] = useState('');

  // Saved Reports
  const [savedReports, setSavedReports] = useState<{ name: string; created_at: number }[]>([]);
  const [currentReportName, setCurrentReportName] = useState<string | null>(null);
  const [saveNameInput, setSaveNameInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [canManageReports, setCanManageReports] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch('/api/users/me').then(async res => {
      const data = res.ok ? await res.json() : null;
      if (active) setCanManageReports(data?.can_manage_reports === true);
    }).catch(() => { if (active) setCanManageReports(false); });
    return () => { active = false; };
  }, []);

  // Resolve and validate the source before any import/report request.
  const resolveTimes = useCallback(async (): Promise<WarControlsSource> => {
    if (rangeError) throw new Error(rangeError);
    if (warId.trim()) {
      setStatusMsg(`Fetching war details for ID ${warId.trim()}...`);
      const res = await apiFetch(`/api/war/get-war-times?warId=${encodeURIComponent(warId.trim())}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch war details');
      const { start, end, warResult: fetchedResult } = data;
      const error = validateWarControlsRange(start, end, MAX_WAR_CONTROLS_DAYS);
      if (error) throw new Error(`War ID returned an invalid range: ${error}`);
      const startISO = new Date(start * 1000).toISOString();
      const endISO = new Date(end * 1000).toISOString();
      setStartDate(startISO.slice(0, 10));
      setStartTime(startISO.slice(11, 19));
      setEndDate(endISO.slice(0, 10));
      setEndTime(endISO.slice(11, 19));
      return { version: 1, from: start, to: end, warId: warId.trim(),
        warResult: fetchedResult === 'victory' || fetchedResult === 'defeat' ? fetchedResult : 'unknown' };
    }
    return { version: 1, from: parseWarControlsUTC(startDate, startTime)!,
      to: parseWarControlsUTC(endDate, endTime)!, warId: null, warResult: 'unknown' };
  }, [warId, startDate, startTime, endDate, endTime, rangeError]);

  // ── Fetch Data ────────────────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    setAttackStatus('running');
    setReviveStatus('running');
    try {
      const source = await resolveTimes();
      const { from: fromTs, to: toTs } = source;
      
      setStatusMsg('Fetching attacks from Torn API… This may take a while.');
      // A refresh may update this report's outcome, but another range must not.
      if (!currentReportName && reportSource?.from === source.from && reportSource.to === source.to && reportSource.warId === source.warId) {
        setWarResult(source.warResult);
      }
      
      // Fetch Attacks
      const attacksRes = await apiFetch(`/api/war/fetch-attacks`, {
        method: 'POST',
        body: JSON.stringify({ from: fromTs, to: toTs }),
      });
      const attacksData = await attacksRes.json();
      if (!attacksRes.ok) throw new Error(attacksData.error || 'Failed to fetch attacks');
      
      // Fetch Revives
      setStatusMsg('Fetching revives from Torn API… This may take a while.');
      const revivesRes = await apiFetch(`/api/war/fetch-revives`, {
        method: 'POST',
        body: JSON.stringify({ from: fromTs, to: toTs }),
      });
      const revivesData = await revivesRes.json();
      if (!revivesRes.ok) throw new Error(revivesData.error || 'Failed to fetch revives');
      
      setStatusMsg(`✓ Data fetched: ${attacksData.inserted} attacks, ${revivesData.inserted} revives imported.`);
      setAttackStatus('done');
      setReviveStatus('done');
    } catch (err) {
      setStatusMsg(`✗ Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
      setAttackStatus('error');
      setReviveStatus('error');
    }
  }, [resolveTimes, reportSource, currentReportName]);

  // ── Clear Data ───────────────────────────────────────────────────────────
  const clearData = useCallback(async () => {
    if (!canManageReports) return;
    if (!confirm('Clear all attack and revive data? This cannot be undone.')) return;
    setClearStatus('running');
    setStatusMsg('Clearing all data…');
    try {
      const res = await apiFetch(`/api/war/clear`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setStatusMsg('✓ All data cleared.');
      setClearStatus('done');
      setReport(null);
      setReportSource(null);
    } catch (err) {
      setStatusMsg(`✗ Error clearing data: ${err instanceof Error ? err.message : 'Unknown error'}`);
      setClearStatus('error');
    }
  }, [canManageReports]);

  // ── Load Report ──────────────────────────────────────────────────────────
  const loadReport = useCallback(async () => {
    setLoadingReport(true);
    try {
      const source = await resolveTimes();
      const { from: fromTs, to: toTs } = source;
      
      const res = await apiFetch(`/api/war/report?from=${fromTs}&to=${toTs}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setReport(data);
      setReportSource(source);
      setWarResult(source.warResult);
      setCurrentReportName(null);
      setStatusMsg('✓ Report loaded successfully.');
    } catch (err) {
      setStatusMsg(`✗ Error loading report: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setLoadingReport(false);
    }
  }, [resolveTimes]);

  // Set default save name when a new live report is loaded

  useEffect(() => {
    if (report && reportSource && !currentReportName) {
      const oppFaction = report.meta?.opposingFactionName || 'Unknown Faction';
      setSaveNameInput(`${oppFaction} ${formatWarControlsUTC(reportSource.from).slice(0, 10)} to ${formatWarControlsUTC(reportSource.to).slice(0, 10)}`);
    }
  }, [report, currentReportName, reportSource]);

  // ── Saved Reports Management ─────────────────────────────────────────────
  
  const loadSavedReportsList = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/war/reports`);
      if (res.ok) {
        const data = await res.json();
        setSavedReports(data);
      }
    } catch (err) {
      console.error('Failed to load saved reports list', err);
    }
  }, []);

  useEffect(() => {
    loadSavedReportsList();
  }, [loadSavedReportsList]);

  const loadReportByName = useCallback(async (name: string) => {
    setLoadingReport(true);
    try {
      const res = await apiFetch(`/api/war/reports/${encodeURIComponent(name)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      const source = readWarControlsSource(data);
      setReport(data);
      setReportSource(source);
      setWarResult(source?.warResult || 'unknown');
      if (source) {
        const startISO = new Date(source.from * 1000).toISOString();
        const endISO = new Date(source.to * 1000).toISOString();
        setStartDate(startISO.slice(0, 10));
        setStartTime(startISO.slice(11, 19));
        setEndDate(endISO.slice(0, 10));
        setEndTime(endISO.slice(11, 19));
        setWarId(source.warId || '');
      }
      setCurrentReportName(name);
      setStatusMsg(`✓ Loaded saved report: ${name}`);
    } catch (err) {
      setStatusMsg(`✗ Error loading report '${name}': ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setLoadingReport(false);
    }
  }, []);

  const deleteReport = useCallback(async (name: string) => {
    if (!canManageReports) return;
    if (!confirm(`Are you sure you want to delete the report '${name}'?`)) return;
    try {
      const res = await apiFetch(`/api/war/reports/${encodeURIComponent(name)}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed');
      }
      setStatusMsg(`✓ Deleted report: ${name}`);
      if (currentReportName === name) {
        setReport(null);
        setReportSource(null);
        setCurrentReportName(null);
      }
      loadSavedReportsList();
    } catch (err) {
      setStatusMsg(`✗ Error deleting report '${name}': ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  }, [canManageReports, currentReportName, loadSavedReportsList]);

  const saveReport = useCallback(async () => {
    if (!canManageReports || !report || !saveNameInput.trim()) return;
    setIsSaving(true);
    try {
      const name = saveNameInput.trim();
      const res = await apiFetch(`/api/war/reports`, {
        method: 'POST',
        body: JSON.stringify({ name, data: { ...report, ...(reportSource ? { warControlsSource: { ...reportSource, warResult } } : {}) }, warResult }),
      });
      if (!res.ok) {
        if (res.status === 409) throw new Error('A report with this name already exists or has protected payouts. Choose a different name to save this report.');
        const data = await res.json();
        throw new Error(data.error || 'Failed');
      }
      setStatusMsg(`✓ Report saved as '${name}'`);
      setCurrentReportName(name);
      setSaveNameInput('');
      loadSavedReportsList();
    } catch (err) {
      setStatusMsg(`✗ Error saving report: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setIsSaving(false);
    }
  }, [canManageReports, report, reportSource, warResult, saveNameInput, loadSavedReportsList]);

  const isRunning = attackStatus === 'running' || reviveStatus === 'running' || clearStatus === 'running';

  return (
    <div className="space-y-8">

      {/* ── Saved Reports Panel ─────────────────────────────────────────── */}
      {savedReports.length > 0 && (
        <div className="card bg-base-300 border border-base-content/10 shadow-xl p-4 sm:p-6 mb-6">
          <h2 className="text-lg font-bold font-['Cinzel_Decorative','Cinzel',serif] tracking-widest uppercase text-primary mb-4">
            📁 Saved Reports
          </h2>
          <div className="flex flex-wrap gap-3">
            {savedReports.map(sr => (
              <div key={sr.name} className="join border border-base-content/10">
                <button 
                  onClick={() => loadReportByName(sr.name)}
                  disabled={isRunning || loadingReport || isSaving}
                  className={`btn btn-sm join-item ${currentReportName === sr.name ? 'btn-primary' : 'btn-ghost'}`}
                >
                  {sr.name}
                </button>
                {canManageReports && <button
                  onClick={() => deleteReport(sr.name)}
                  disabled={isRunning || loadingReport || isSaving}
                  className="btn btn-sm btn-ghost join-item text-error hover:bg-error/20"
                  title="Delete Report"
                >
                  ✕
                </button>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Data Controls Panel ─────────────────────────────────────────── */}
      <div className="card bg-base-300 border border-base-content/10 shadow-xl p-4 sm:p-6">
        <h2 className="text-lg font-bold font-['Cinzel_Decorative','Cinzel',serif] tracking-widest uppercase text-primary mb-4">
          ⚙️ Data Controls
        </h2>

        {/* Date Range */}
        <p className="font-cinzel text-xs tracking-widest uppercase text-base-content/70 mb-2">
          Time Range (UTC)
        </p>
        <div className="flex flex-wrap gap-2 mb-3" aria-label="UTC range presets">
          {[1, 7, 31].map(days => (
            <button key={days} className="btn btn-ghost btn-xs" disabled={isRunning || loadingReport || isSaving}
              onClick={() => applyPreset(days)}>{days === 1 ? 'Today (UTC)' : `Last ${days} UTC days`}</button>
          ))}
        </div>
        <p id="war-controls-range-help" className="text-xs text-base-content/70 mb-3">
          Start and end are UTC, inclusive, with a maximum range of {MAX_WAR_CONTROLS_DAYS} days. Presets select UTC calendar days including today and clear War ID.
        </p>
        <div className="flex flex-col lg:flex-row gap-3 mb-4">
          <fieldset disabled={usingWarId || isRunning || loadingReport || isSaving} aria-describedby="war-controls-range-help war-controls-range-error"
            className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1 min-w-0 bg-base-100 p-3 rounded-lg border border-base-content/10 disabled:opacity-60">
            <legend className="sr-only">Manual UTC range</legend>
            <div>
              <label htmlFor="war-controls-start-date" className="label text-xs py-1">Start Date (UTC)</label>
              <input id="war-controls-start-date" type="date" required value={startDate} onChange={e => setStartDate(e.target.value)}
                aria-invalid={!usingWarId && Boolean(rangeError)}
                className="input input-bordered input-sm w-full" />
            </div>
            <div>
              <label htmlFor="war-controls-start-time" className="label text-xs py-1">Start Time (UTC)</label>
              <input id="war-controls-start-time" type="time" step="1" required value={startTime} onChange={e => setStartTime(e.target.value)}
                aria-invalid={!usingWarId && Boolean(rangeError)}
                className="input input-bordered input-sm w-full" />
            </div>
            <div>
              <label htmlFor="war-controls-end-date" className="label text-xs py-1">End Date (UTC)</label>
              <input id="war-controls-end-date" type="date" required value={endDate} onChange={e => setEndDate(e.target.value)}
                aria-invalid={!usingWarId && Boolean(rangeError)}
                className="input input-bordered input-sm w-full" />
            </div>
            <div>
              <label htmlFor="war-controls-end-time" className="label text-xs py-1">End Time (UTC)</label>
              <input id="war-controls-end-time" type="time" step="1" required value={endTime} onChange={e => setEndTime(e.target.value)}
                aria-invalid={!usingWarId && Boolean(rangeError)}
                className="input input-bordered input-sm w-full" />
            </div>
          </fieldset>

          <div className="bg-base-100 p-3 rounded-lg border border-base-content/10 lg:w-60">
            <label htmlFor="war-controls-war-id" className="label text-xs py-1">War ID (optional override)</label>
            <input id="war-controls-war-id" type="text" inputMode="numeric" placeholder="e.g. 46631" value={warId} onChange={e => setWarId(e.target.value)}
              disabled={isRunning || loadingReport || isSaving} aria-describedby="war-controls-war-id-help war-controls-range-error" aria-invalid={usingWarId && Boolean(rangeError)}
              className="input input-bordered input-sm w-full" />
            <p id="war-controls-war-id-help" className="text-xs text-base-content/70 mt-2">
              Overrides the manual UTC range and uses the fetched war outcome. Clear it to enter a manual range; manual outcomes are unknown.
            </p>
          </div>
        </div>
        <p id="war-controls-range-error" className="text-sm text-error mb-3" aria-live="polite">{rangeError}</p>

        {/* Action Buttons */}
        <div className={`grid grid-cols-1 ${canManageReports ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3`}>
          <button onClick={() => fetchData()} disabled={isRunning || loadingReport || isSaving || Boolean(rangeError)} className="btn btn-primary">
            {attackStatus === 'running' || reviveStatus === 'running' ? <span className="loading loading-spinner loading-sm"></span> : '⚔️ Fetch Data'}
          </button>
          <button onClick={() => loadReport()} disabled={isRunning || loadingReport || isSaving || Boolean(rangeError)} className="btn btn-primary btn-outline">
            {loadingReport ? <span className="loading loading-spinner loading-sm"></span> : '📊 Load Report'}
          </button>
          {canManageReports && <button onClick={clearData} disabled={isRunning || loadingReport || isSaving} className="btn btn-error">
            🗑️ Clear Data
          </button>}
        </div>

        {/* Status Message */}
        {statusMsg && (
          <div className={`alert mt-4 ${statusMsg.startsWith('✓') ? 'alert-success' : statusMsg.startsWith('✗') ? 'alert-error' : 'alert-info'}`}>
            <span>{statusMsg}</span>
          </div>
        )}
      </div>

      {/* ── Report Section ─────────────────────────────────────────────── */}
      {!report && !loadingReport && (
        <div className="text-center py-12 text-base-content/70 italic text-sm">
          Use the controls above to fetch data, then click <strong className="text-primary">Load Report</strong> to view the analysis.
        </div>
      )}

      {report && (
        <>
          <p className="text-sm text-base-content/70" aria-live="polite">
            {reportSource
              ? `Report range: ${formatWarControlsUTC(reportSource.from)} to ${formatWarControlsUTC(reportSource.to)} · ${reportSource.warId ? `War ID ${reportSource.warId}` : 'Manual range'} · Outcome: ${warResult}`
              : 'Source range and outcome unavailable for this legacy saved report.'}
          </p>
          {/* ═══════════ SAVE / HEADER SECTION ═══════════ */}
          <div className="card bg-base-300 border border-base-content/10 p-4 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex flex-col md:flex-row items-center gap-4 w-full">
              <h3 className="font-cinzel text-primary text-base font-semibold whitespace-nowrap">
                {currentReportName ? `Viewing: ${currentReportName}` : 'Viewing Live Data'}
              </h3>
              
              <div className="join md:ml-auto shrink-0">
                <button
                  onClick={() => setViewMode('summary')}
                  className={`btn btn-sm join-item ${viewMode === 'summary' ? 'btn-active btn-primary' : 'btn-ghost'}`}
                >
                  Summary
                </button>
                <button
                  onClick={() => setViewMode('raw')}
                  className={`btn btn-sm join-item ${viewMode === 'raw' ? 'btn-active btn-primary' : 'btn-ghost'}`}
                >
                  Raw Data
                </button>
                <a
                  href={warControlsUrl(base, `war/accolades?${currentReportName ? `reportName=${encodeURIComponent(currentReportName)}` : `from=${reportSource!.from}&to=${reportSource!.to}&warResult=${warResult}`}`)}
                  className="btn btn-sm join-item btn-secondary btn-outline"
                >
                  🏆 Accolades
                </a>
              </div>
            </div>
            {!currentReportName && canManageReports && (
              <div className="flex items-center gap-2 w-full md:w-auto">
                <input 
                  type="text" 
                  placeholder="Report Name..." 
                  value={saveNameInput}
                  onChange={e => setSaveNameInput(e.target.value)}
                  className="input input-bordered input-sm w-full sm:w-64"
                />
                <button 
                  onClick={saveReport} 
                  disabled={isSaving || isRunning || loadingReport || !saveNameInput.trim()}
                  className="btn btn-primary btn-sm shrink-0"
                >
                  {isSaving ? <span className="loading loading-spinner loading-xs"></span> : '💾 Save As'}
                </button>
              </div>
            )}
          </div>

          {viewMode === 'raw' ? (
            <div className="space-y-6 mt-6">
              <div className="card bg-base-300 border border-base-content/10 p-4 flex items-center justify-between">
                <input 
                  type="text" 
                  placeholder="Search raw data (e.g. name, result)..." 
                  value={rawSearch} 
                  onChange={e => setRawSearch(e.target.value)} 
                  className="input input-bordered input-sm w-full max-w-md"
                />
              </div>

              {/* Raw Attacks */}
              <div className="card bg-base-300 border border-base-content/10 p-4 shadow-md">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="font-cinzel text-primary text-base font-semibold">Raw Attacks</h3>
                </div>
                <DataTable 
                  columns={[
                    { key: 'started', label: 'Time (UTC)' },
                    { key: 'attacker_name', label: 'Attacker' },
                    { key: 'category', label: 'Category' },
                    { key: 'result', label: 'Result' },
                    { key: 'chain', label: 'Chain' },
                    { key: 'respect_gain', label: 'Respect' },
                  ]}
                  rows={(report.attacks.raw || [])
                    .filter(a => JSON.stringify(a).toLowerCase().includes(rawSearch.toLowerCase()))
                    .map(a => ({
                      ...a,
                      started: formatWarControlsUTC(a.started),
                    }))}
                />
              </div>

              {/* Raw Revives */}
              <div className="card bg-base-300 border border-base-content/10 p-4 shadow-md">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="font-cinzel text-primary text-base font-semibold">Raw Revives</h3>
                </div>
                <DataTable 
                  columns={[
                    { key: 'timestamp', label: 'Time (UTC)' },
                    { key: 'reviver_name', label: 'Reviver' },
                    { key: 'target_name', label: 'Target' },
                    { key: 'target_faction_name', label: 'Target Faction' },
                    { key: 'result', label: 'Result' },
                    { key: 'success_chance', label: 'Chance %' },
                  ]}
                  rows={(report.revives.raw || [])
                    .filter(r => JSON.stringify(r).toLowerCase().includes(rawSearch.toLowerCase()))
                    .map(r => ({
                      ...r,
                      timestamp: formatWarControlsUTC(r.timestamp),
                    }))}
                />
              </div>
            </div>
          ) : (
            <WarReportSummary report={report as ReportData} reportName={currentReportName} />
          )}
        </>
      )}
    </div>
  );
}
