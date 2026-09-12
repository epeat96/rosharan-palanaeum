import { useState, useCallback, useEffect } from 'react';
import { apiFetch } from '../lib/api-client';
import type { ReportData } from './war/types';
import { WarReportSummary } from './war/WarReportSummary';

type JobStatus = 'idle' | 'running' | 'done' | 'error';

// ── Helpers ──────────────────────────────────────────────────────────────────

function getApiKey(): string | null {
  try { return localStorage.getItem('rosharan_torn_api_key'); }
  catch { return null; }
}

function getBase(): string {
  try {
    const b = import.meta.env.BASE_URL;
    return b === '/' ? '' : b;
  } catch { return ''; }
}

function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function toUTCTimestamp(dateStr: string, timeStr: string): number {
  const dt = new Date(`${dateStr}T${timeStr}Z`);
  return Math.floor(dt.getTime() / 1000);
}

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
  const base = getBase();

  // Date range — default last 7 days
  const today = new Date();
  const weekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
  const [startDate, setStartDate] = useState(formatDate(weekAgo));
  const [startTime, setStartTime] = useState('00:00:00');
  const [endDate, setEndDate] = useState(formatDate(today));
  const [endTime, setEndTime] = useState('23:59:59');

  const [warId, setWarId] = useState('');
  const [warResult, setWarResult] = useState('unknown');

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

  const initDb = useCallback(async () => {
    await apiFetch(`/api/war/init-db`, { method: 'POST' });
  }, []);

  // Helper to get times either from War ID or inputs
  const resolveTimes = useCallback(async () => {
    if (warId.trim()) {
      setStatusMsg(`Fetching war details for ID ${warId}...`);
      const res = await apiFetch(`/api/war/get-war-times?warId=${encodeURIComponent(warId.trim())}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch war details');
      
      const { start, end, warResult: fetchedResult } = data;
      
      // Update inputs for UX
      const startDateObj = new Date(start * 1000);
      const endDateObj = new Date(end * 1000);
      setStartDate(formatDate(startDateObj));
      setStartTime(startDateObj.toISOString().substr(11, 8));
      setEndDate(formatDate(endDateObj));
      setEndTime(endDateObj.toISOString().substr(11, 8));
      if (fetchedResult) setWarResult(fetchedResult);
      
      return { fromTs: start, toTs: end };
    }
    return {
      fromTs: toUTCTimestamp(startDate, startTime),
      toTs: toUTCTimestamp(endDate, endTime)
    };
  }, [warId, startDate, startTime, endDate, endTime]);

  // ── Fetch Data ────────────────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    setAttackStatus('running');
    setReviveStatus('running');
    try {
      const { fromTs, toTs } = await resolveTimes();
      
      setStatusMsg('Fetching attacks from Torn API… This may take a while.');
      await initDb();
      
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
  }, [resolveTimes, initDb]);

  // ── Clear Data ───────────────────────────────────────────────────────────
  const clearData = useCallback(async () => {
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
    } catch (err) {
      setStatusMsg(`✗ Error clearing data: ${err instanceof Error ? err.message : 'Unknown error'}`);
      setClearStatus('error');
    }
  }, [base]);

  // ── Load Report ──────────────────────────────────────────────────────────
  const loadReport = useCallback(async () => {
    setLoadingReport(true);
    setCurrentReportName(null);
    try {
      const { fromTs, toTs } = await resolveTimes();
      await initDb();
      
      const res = await apiFetch(`/api/war/report?from=${fromTs}&to=${toTs}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setReport(data);
      setStatusMsg('✓ Report loaded successfully.');
    } catch (err) {
      setStatusMsg(`✗ Error loading report: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setLoadingReport(false);
    }
  }, [initDb, resolveTimes]);

  // Set default save name when a new live report is loaded

  useEffect(() => {
    if (report && !currentReportName) {
      const oppFaction = report.meta?.opposingFactionName || 'Unknown Faction';
      setSaveNameInput(`${oppFaction} ${startDate} to ${endDate}`);
    }
  }, [report, currentReportName, startDate, endDate]);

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
  }, [base]);

  useEffect(() => {
    loadSavedReportsList();
  }, [loadSavedReportsList]);

  const loadReportByName = useCallback(async (name: string) => {
    setLoadingReport(true);
    try {
      const res = await apiFetch(`/api/war/reports/${encodeURIComponent(name)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setReport(data);
      setCurrentReportName(name);
      setStatusMsg(`✓ Loaded saved report: ${name}`);
    } catch (err) {
      setStatusMsg(`✗ Error loading report '${name}': ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setLoadingReport(false);
    }
  }, [base]);

  const deleteReport = useCallback(async (name: string) => {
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
        setCurrentReportName(null);
      }
      loadSavedReportsList();
    } catch (err) {
      setStatusMsg(`✗ Error deleting report '${name}': ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  }, [currentReportName, loadSavedReportsList]);

  const saveReport = useCallback(async () => {
    if (!report || !saveNameInput.trim()) return;
    setIsSaving(true);
    try {
      const name = saveNameInput.trim();
      const res = await apiFetch(`/api/war/reports`, {
        method: 'POST',
        body: JSON.stringify({ name, data: report, warResult }),
      });
      if (!res.ok) {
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
  }, [report, saveNameInput, loadSavedReportsList]);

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
                  className={`btn btn-sm join-item ${currentReportName === sr.name ? 'btn-primary' : 'btn-ghost'}`}
                >
                  {sr.name}
                </button>
                <button 
                  onClick={() => deleteReport(sr.name)}
                  className="btn btn-sm btn-ghost join-item text-error hover:bg-error/20"
                  title="Delete Report"
                >
                  ✕
                </button>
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
        <div className="flex flex-col lg:flex-row gap-3 mb-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1 bg-base-100 p-3 rounded-lg border border-base-content/10">
            <div>
              <label className="label text-xs py-1">Start Date</label>
              <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)}
                className="input input-bordered input-sm w-full" />
            </div>
            <div>
              <label className="label text-xs py-1">Start Time</label>
              <input type="text" placeholder="HH:MM:SS" value={startTime} onChange={e => setStartTime(e.target.value)}
                className="input input-bordered input-sm w-full" />
            </div>
            <div>
              <label className="label text-xs py-1">End Date</label>
              <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)}
                className="input input-bordered input-sm w-full" />
            </div>
            <div>
              <label className="label text-xs py-1">End Time</label>
              <input type="text" placeholder="HH:MM:SS" value={endTime} onChange={e => setEndTime(e.target.value)}
                className="input input-bordered input-sm w-full" />
            </div>
          </div>

          <div className="bg-base-100 p-3 rounded-lg border border-base-content/10 lg:w-48">
            <label className="label text-xs py-1">War ID (Auto-Config)</label>
            <input type="text" placeholder="e.g. 46631" value={warId} onChange={e => setWarId(e.target.value)}
              className="input input-bordered input-sm w-full" />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button onClick={() => fetchData()} disabled={isRunning} className="btn btn-primary">
            {attackStatus === 'running' || reviveStatus === 'running' ? <span className="loading loading-spinner loading-sm"></span> : '⚔️ Fetch Data'}
          </button>
          <button onClick={() => loadReport()} disabled={isRunning || loadingReport} className="btn btn-primary btn-outline">
            {loadingReport ? <span className="loading loading-spinner loading-sm"></span> : '📊 Load Report'}
          </button>
          <button onClick={clearData} disabled={isRunning} className="btn btn-error">
            🗑️ Clear Data
          </button>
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
                  href={`/war/accolades?${currentReportName ? `reportName=${encodeURIComponent(currentReportName)}` : `from=${toUTCTimestamp(startDate, startTime)}&to=${toUTCTimestamp(endDate, endTime)}&warResult=${warResult}`}`}
                  className="btn btn-sm join-item btn-secondary btn-outline"
                >
                  🏆 Accolades
                </a>
              </div>
            </div>
            {!currentReportName && (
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
                  disabled={isSaving || !saveNameInput.trim()}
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
                    { key: 'started', label: 'Time' },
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
                      started: new Date(a.started * 1000).toLocaleString(),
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
                    { key: 'timestamp', label: 'Time' },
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
                      timestamp: new Date(r.timestamp * 1000).toLocaleString(),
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
