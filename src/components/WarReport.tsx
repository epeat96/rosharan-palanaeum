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
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
        <thead>
          <tr>
            {columns.map(col => (
              <th key={col.key} style={{
                fontFamily: "'Cinzel', serif",
                fontSize: '0.68rem',
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: 'var(--gold-bright)',
                borderBottom: '2px solid var(--bronze-frame)',
                padding: '0.5rem 0.75rem',
                textAlign: col.key === 'member' ? 'left' : 'right',
                whiteSpace: 'nowrap',
              }}>
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} style={{ borderBottom: '1px solid rgba(92,61,30,0.2)' }}>
              {columns.map(col => (
                <td key={col.key} style={{
                  padding: '0.5rem 0.75rem',
                  color: 'var(--parchment-bright)',
                  textAlign: col.key === 'member' ? 'left' : 'right',
                  whiteSpace: 'nowrap',
                }}>
                  {String(row[col.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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

  // ── Fetch Attacks ────────────────────────────────────────────────────────
  const fetchAttacks = useCallback(async (overrideFrom?: number, overrideTo?: number) => {
    setAttackStatus('running');
    setStatusMsg('Fetching attacks from Torn API… This may take a while.');
    try {
      await initDb();
      const fromTs = overrideFrom ?? toUTCTimestamp(startDate, startTime);
      const toTs = overrideTo ?? toUTCTimestamp(endDate, endTime);
      const res = await apiFetch(`/api/war/fetch-attacks`, {
        method: 'POST',
        body: JSON.stringify({ from: fromTs, to: toTs }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setStatusMsg(`✓ Attacks fetched: ${data.pages} pages, ${data.inserted} attacks imported.`);
      setAttackStatus('done');
    } catch (err) {
      setStatusMsg(`✗ Error fetching attacks: ${err instanceof Error ? err.message : 'Unknown error'}`);
      setAttackStatus('error');
    }
  }, [base, startDate, startTime, endDate, endTime, initDb]);

  // ── Fetch Revives ────────────────────────────────────────────────────────
  const fetchRevives = useCallback(async (overrideFrom?: number, overrideTo?: number) => {
    setReviveStatus('running');
    setStatusMsg('Fetching revives from Torn API… This may take a while.');
    try {
      await initDb();
      const fromTs = overrideFrom ?? toUTCTimestamp(startDate, startTime);
      const toTs = overrideTo ?? toUTCTimestamp(endDate, endTime);
      const res = await apiFetch(`/api/war/fetch-revives`, {
        method: 'POST',
        body: JSON.stringify({ from: fromTs, to: toTs }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setStatusMsg(`✓ Revives fetched: ${data.pages} pages, ${data.inserted} war-target revives imported.`);
      setReviveStatus('done');
    } catch (err) {
      setStatusMsg(`✗ Error fetching revives: ${err instanceof Error ? err.message : 'Unknown error'}`);
      setReviveStatus('error');
    }
  }, [base, startDate, startTime, endDate, endTime, initDb]);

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
  const loadReport = useCallback(async (overrideFrom?: number, overrideTo?: number) => {
    setLoadingReport(true);
    setCurrentReportName(null);
    try {
      await initDb();
      const fromTs = overrideFrom ?? toUTCTimestamp(startDate, startTime);
      const toTs = overrideTo ?? toUTCTimestamp(endDate, endTime);
      const res = await apiFetch(`/api/war/report?from=${fromTs}&to=${toTs}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setReport(data);
    } catch (err) {
      setStatusMsg(`✗ Error loading report: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setLoadingReport(false);
    }
  }, [initDb, startDate, startTime, endDate, endTime]);

  const loadFromWarId = useCallback(async () => {
    setStatusMsg(`Fetching war details for ID ${warId}...`);
    try {
      const res = await apiFetch(`/api/war/get-war-times?warId=${encodeURIComponent(warId)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch war details');
      
      const { start, end } = data;
      
      // Update inputs for UX
      const startDateObj = new Date(start * 1000);
      const endDateObj = new Date(end * 1000);
      setStartDate(formatDate(startDateObj));
      setStartTime(startDateObj.toISOString().substr(11, 8));
      setEndDate(formatDate(endDateObj));
      setEndTime(endDateObj.toISOString().substr(11, 8));

      // Run pipeline
      await fetchAttacks(start, end);
      await fetchRevives(start, end);
      await loadReport(start, end);
      
      setStatusMsg(`✓ Successfully loaded data for War ID ${warId}`);
    } catch (err) {
      setStatusMsg(`✗ Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  }, [warId, fetchAttacks, fetchRevives, loadReport]);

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
        body: JSON.stringify({ name, data: report }),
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


  const reviveColumns = [
    { key: 'member', label: 'Member' },
    { key: 'total', label: 'Total' },
    { key: 'successful', label: 'Successful' },
    { key: 'failed', label: 'Failed' },
    { key: 'avgChancePct', label: 'Avg Chance %' },
  ];

  return (
    <div className="space-y-8">

      {/* ── Saved Reports Panel ─────────────────────────────────────────── */}
      {savedReports.length > 0 && (
        <div className="stat-card rounded-lg p-6">
          <h2 style={{
            fontFamily: "'Cinzel Decorative', 'Cinzel', serif",
            fontSize: '1.1rem',
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            color: 'var(--gold-bright)',
            marginBottom: '1rem',
          }}>
            📁 Saved Reports
          </h2>
          <div className="flex flex-wrap gap-3">
            {savedReports.map(sr => (
              <div key={sr.name} className="flex items-center" style={{
                background: 'rgba(20,15,8,0.8)',
                border: '1px solid var(--bronze-frame)',
                borderRadius: '6px',
                overflow: 'hidden'
              }}>
                <button 
                  onClick={() => loadReportByName(sr.name)}
                  className="px-3 py-1.5 hover:bg-stone-800 transition-colors"
                  style={{ color: currentReportName === sr.name ? 'var(--gold-shine)' : 'var(--parchment-bright)', fontSize: '0.85rem' }}
                >
                  {sr.name}
                </button>
                <button 
                  onClick={() => deleteReport(sr.name)}
                  className="px-2 py-1.5 hover:bg-red-900/30 transition-colors border-l border-bronze-frame"
                  style={{ color: 'var(--crimson-bright)', fontSize: '0.75rem' }}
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
      <div className="stat-card rounded-lg p-6">
        <h2 style={{
          fontFamily: "'Cinzel Decorative', 'Cinzel', serif",
          fontSize: '1.1rem',
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          color: 'var(--gold-bright)',
          marginBottom: '1.25rem',
        }}>
          ⚙️ Data Controls
        </h2>

        {/* Date Range */}
        <div style={{ marginBottom: '1rem' }}>
          <p style={{ fontFamily: "'Cinzel', serif", fontSize: '0.7rem', letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--parchment-mid)', marginBottom: '0.5rem' }}>
            Time Range (UTC)
          </p>
          <div className="flex flex-col md:flex-row gap-4 mb-4">
            <div className="flex items-end gap-3 flex-1 bg-stone-900/40 p-3 rounded border border-stone-800">
              <div className="flex-1">
                <label style={{ fontSize: '0.7rem', color: 'var(--parchment-mid)' }}>Start Date</label>
                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)}
                  className="parchment-input w-full rounded px-2 py-1.5 text-sm" />
              </div>
              <div className="flex-1">
                <label style={{ fontSize: '0.7rem', color: 'var(--parchment-mid)' }}>Start Time</label>
                <input type="text" placeholder="HH:MM:SS" pattern="[0-2][0-9]:[0-5][0-9]:[0-5][0-9]" value={startTime} onChange={e => setStartTime(e.target.value)}
                  className="parchment-input w-full rounded px-2 py-1.5 text-sm" />
              </div>
              <div className="flex-1">
                <label style={{ fontSize: '0.7rem', color: 'var(--parchment-mid)' }}>End Date</label>
                <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)}
                  className="parchment-input w-full rounded px-2 py-1.5 text-sm" />
              </div>
              <div className="flex-1">
                <label style={{ fontSize: '0.7rem', color: 'var(--parchment-mid)' }}>End Time</label>
                <input type="text" placeholder="HH:MM:SS" pattern="[0-2][0-9]:[0-5][0-9]:[0-5][0-9]" value={endTime} onChange={e => setEndTime(e.target.value)}
                  className="parchment-input w-full rounded px-2 py-1.5 text-sm" />
              </div>
            </div>

            <div className="flex items-end gap-2 shrink-0 bg-stone-900/40 p-3 rounded border border-stone-800">
              <div>
                <label style={{ fontSize: '0.7rem', color: 'var(--parchment-mid)' }}>War ID (Auto-Config)</label>
                <input type="text" placeholder="e.g. 46631" value={warId} onChange={e => setWarId(e.target.value)}
                  className="parchment-input w-full rounded px-2 py-1.5 text-sm" />
              </div>
              <button 
                onClick={loadFromWarId} 
                disabled={isRunning || !warId.trim()} 
                className="btn-gold rounded px-3 py-1.5 text-sm h-[32px] shrink-0"
                style={{ opacity: isRunning || !warId.trim() ? 0.5 : 1, cursor: isRunning || !warId.trim() ? 'not-allowed' : 'pointer' }}>
                Load from ID
              </button>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <button onClick={() => fetchAttacks()} disabled={isRunning} className="btn-gold rounded py-2 px-3"
            style={{ opacity: isRunning ? 0.5 : 1, cursor: isRunning ? 'not-allowed' : 'pointer' }}>
            {attackStatus === 'running' ? '⏳ Fetching…' : '⚔️ Fetch Attacks'}
          </button>
          <button onClick={() => fetchRevives()} disabled={isRunning} className="btn-gold rounded py-2 px-3"
            style={{ opacity: isRunning ? 0.5 : 1, cursor: isRunning ? 'not-allowed' : 'pointer' }}>
            {reviveStatus === 'running' ? '⏳ Fetching…' : '💉 Fetch Revives'}
          </button>
          <button onClick={() => loadReport()} disabled={isRunning || loadingReport} className="btn-gold rounded py-2 px-3"
            style={{ opacity: isRunning || loadingReport ? 0.5 : 1, cursor: isRunning || loadingReport ? 'not-allowed' : 'pointer' }}>
            {loadingReport ? '⏳ Loading…' : '📊 Load Report'}
          </button>
          <button onClick={clearData} disabled={isRunning} className="btn-crimson rounded py-2 px-3"
            style={{ opacity: isRunning ? 0.5 : 1, cursor: isRunning ? 'not-allowed' : 'pointer' }}>
            🗑️ Clear Data
          </button>
        </div>

        {/* Status Message */}
        {statusMsg && (
          <div style={{
            marginTop: '1rem',
            padding: '0.75rem 1rem',
            borderRadius: '6px',
            background: statusMsg.startsWith('✓') ? 'rgba(13,74,52,0.3)' : statusMsg.startsWith('✗') ? 'rgba(139,26,26,0.3)' : 'rgba(92,61,30,0.2)',
            border: `1px solid ${statusMsg.startsWith('✓') ? 'var(--gem-mid)' : statusMsg.startsWith('✗') ? 'var(--crimson)' : 'var(--bronze-frame)'}`,
            fontSize: '0.85rem',
            color: 'var(--parchment-bright)',
          }}>
            {statusMsg}
          </div>
        )}
      </div>

      {/* ── Report Section ─────────────────────────────────────────────── */}
      {!report && !loadingReport && (
        <div style={{
          textAlign: 'center',
          padding: '3rem',
          color: 'var(--parchment-mid)',
          fontStyle: 'italic',
          fontSize: '0.9rem',
        }}>
          Use the controls above to fetch data, then click <strong style={{ color: 'var(--gold-bright)' }}>Load Report</strong> to view the analysis.
        </div>
      )}

      {report && (
        <>
          {/* ═══════════ SAVE / HEADER SECTION ═══════════ */}
          <div className="flex flex-col md:flex-row items-center justify-between gap-4 bg-stone-900/50 p-4 rounded-lg border border-bronze-frame">
            <div className="flex flex-col md:flex-row items-center gap-4 w-full">
              <h3 style={{ fontFamily: "'Cinzel', serif", color: 'var(--gold-bright)', fontSize: '1.1rem' }} className="whitespace-nowrap">
                {currentReportName ? `Viewing: ${currentReportName}` : 'Viewing Live Data'}
              </h3>
              
              <div className="flex bg-stone-900 border border-stone-700 rounded p-1 ml-auto shrink-0">
                <button
                  onClick={() => setViewMode('summary')}
                  className={`px-4 py-1 text-xs rounded transition-colors ${viewMode === 'summary' ? 'bg-stone-700 text-stone-100' : 'text-stone-400 hover:text-stone-300'}`}
                >
                  Summary
                </button>
                <button
                  onClick={() => setViewMode('raw')}
                  className={`px-4 py-1 text-xs rounded transition-colors ${viewMode === 'raw' ? 'bg-stone-700 text-stone-100' : 'text-stone-400 hover:text-stone-300'}`}
                >
                  Raw Data
                </button>
              </div>
            </div>
            {!currentReportName && (
              <div className="flex items-center gap-2">
                <input 
                  type="text" 
                  placeholder="Report Name..." 
                  value={saveNameInput}
                  onChange={e => setSaveNameInput(e.target.value)}
                  className="parchment-input rounded px-2 py-1 text-sm w-64"
                />
                <button 
                  onClick={saveReport} 
                  disabled={isSaving || !saveNameInput.trim()}
                  className="btn-gold rounded px-3 py-1 text-xs"
                  style={{ opacity: isSaving || !saveNameInput.trim() ? 0.5 : 1 }}
                >
                  {isSaving ? 'Saving...' : '💾 Save As'}
                </button>
              </div>
            )}
          </div>

          {viewMode === 'raw' ? (
            <div className="space-y-6 mt-6">
              <div className="bg-stone-900/50 p-4 rounded-lg border border-bronze-frame flex items-center justify-between">
                <input 
                  type="text" 
                  placeholder="Search raw data (e.g. name, result)..." 
                  value={rawSearch} 
                  onChange={e => setRawSearch(e.target.value)} 
                  className="parchment-input rounded px-3 py-1.5 text-sm w-full max-w-md"
                />
              </div>

              {/* Raw Attacks */}
              <div className="stat-card rounded-lg p-4">
                <div className="flex justify-between items-center mb-4">
                  <h3 style={{ fontFamily: "'Cinzel', serif", color: 'var(--gold-bright)', fontSize: '1rem' }}>Raw Attacks</h3>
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
              <div className="stat-card rounded-lg p-4">
                <div className="flex justify-between items-center mb-4">
                  <h3 style={{ fontFamily: "'Cinzel', serif", color: 'var(--gold-bright)', fontSize: '1rem' }}>Raw Revives</h3>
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
