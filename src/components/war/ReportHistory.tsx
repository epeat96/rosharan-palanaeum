import { usePageReady } from '../../lib/use-page-ready';
import React, { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../lib/api-client";
import type { ReportFactionIdentity } from '../../lib/report-faction';
import { ReportFactions } from './ReportFactions';
export interface SavedReportEntry extends ReportFactionIdentity {
  trust?: 'server-generated' | 'legacy-unverified';
  id: string;
  name: string;
  revision: number;
  created_at: number | null;
  updated_at: number | null;
  archived_at: number | null;
  war_result?: string;
}
const date = (value: number | null) =>
  value === null
    ? "Date unknown"
    : new Date(value < 1e12 ? value * 1000 : value).toLocaleString('en-GB', {
        timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: false,
      }) + " TCT";
export function ReportHistoryRow({
  entry,
  onLoad,
  disabled = false,
  children,
}: {
  entry: SavedReportEntry;
  onLoad: () => void;
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li className="theme-panel-raised rounded-lg p-4 space-y-3 min-w-0 break-words">
      <button
        className="btn btn-outline min-h-11 h-auto whitespace-normal max-w-full min-w-0 break-words [overflow-wrap:anywhere] text-left justify-start font-semibold"
        aria-label={`Open ${entry.name}`}
        disabled={disabled}
        onClick={onLoad}
      >
        <span className="min-w-0 [overflow-wrap:anywhere]">{entry.name}</span>
      </button>
      <ReportFactions identity={entry} />
      <p className="text-sm">
        {entry.war_result === "victory" ? "Victory" : entry.war_result === "defeat" ? "Defeat" : "Result unknown"}
        {entry.archived_at ? " · Archived" : ""}
      </p>
      <p className="text-sm">
        Updated {date(entry.updated_at ?? entry.created_at)}
      </p>
      {children}
    </li>
  );
}
export function ReportHistory({
  canManage,
  disabled,
  onLoad,
  refreshKey,
  onArchived,
  isOriginCurrent,
}: {
  canManage: boolean;
  disabled: boolean;
  onLoad: (entry: SavedReportEntry, revision?: number) => void;
  refreshKey: number;
  onArchived: (id: string, outcome?: 'archived' | 'unknown') => void;
  isOriginCurrent: () => boolean;
}) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("updated");
  const [direction, setDirection] = useState("desc");
  const [archived, setArchived] = useState("active");
  const [offset, setOffset] = useState(0);
  const [entries, setEntries] = useState<SavedReportEntry[]>([]);
  const [more, setMore] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  usePageReady('war-history', status !== 'loading');
  const [retry, setRetry] = useState(0);
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const operation = useRef(false);
  const [history, setHistory] = useState<{
    id: string;
    rows: SavedReportEntry[];
    offset: number;
    more: boolean;
  } | null>(null);
  const [historyStatus, setHistoryStatus] = useState("");
  const historyAttempt = useRef(0);
  const mounted = useRef(true);
  const archiveAttempt = useRef(0);
  const manage = useRef(canManage);
  manage.current = canManage;
  const origin = useRef(isOriginCurrent);
  origin.current = isOriginCurrent;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; archiveAttempt.current++; historyAttempt.current++; };
  }, []);
  useEffect(() => {
    archiveAttempt.current++;
    operation.current = false;
    setPending(false);
    setConfirm(null);
    setMessage('');
  }, [isOriginCurrent]);
  useEffect(() => {
    if (search.trim() === query) return;
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setOffset(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, query]);
  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    setConfirm(null);
    setHistory(null);
    historyAttempt.current++;
    const params = new URLSearchParams({
      limit: "25",
      offset: String(offset),
      q: query,
      sort,
      direction,
      archived,
    });
    void apiFetch(`/api/war/reports?${params}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data) || data.length > 25) throw new Error();
        if (!controller.signal.aborted) {
          setEntries(data);
          setMore(response.headers.get("X-Has-More") === "true");
          setStatus("ready");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("error");
      });
    return () => controller.abort();
  }, [query, sort, direction, archived, offset, retry, refreshKey]);
  const changeArchive = async (entry: SavedReportEntry) => {
    if (!manage.current || entry.trust === "legacy-unverified" || operation.current || disabled || !mounted.current || !isOriginCurrent()) return;
    operation.current = true;
    const attempt = ++archiveAttempt.current;
    const owner = isOriginCurrent;
    const current = () => mounted.current && archiveAttempt.current === attempt && origin.current === owner && owner();
    let uncertain = true;
    setPending(true);
    setMessage("");
    try {
      const response = await apiFetch(
        `/api/war/reports/id/${encodeURIComponent(entry.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            operation: entry.archived_at ? "restore" : "archive",
            expectedRevision: entry.revision,
          }),
        },
      );
      if (!current()) return;
      // A bounded 4xx refusal is known; transport/body/5xx failures may follow COMMIT.
      uncertain = !(response.status >= 400 && response.status < 500 && response.status !== 408);
      const data = await response.json();
      if (!current()) return;
      if (!response.ok)
        throw new Error(
          response.status === 403
            ? "You do not have permission to change this report."
            : "Report changed. Refresh reports before trying again.",
        );
      if (data?.ok !== true || data.id !== entry.id || !Number.isSafeInteger(data.revision))
        throw new Error('Could not confirm the change. Refresh reports before trying again.');
      setConfirm(null);
      setRetry((value) => value + 1);
      if (!entry.archived_at) onArchived(entry.id);
      setMessage(
        entry.archived_at
          ? "Report restored."
          : "Report archived. Find it under Archived.",
      );
    } catch (err) {
      if (!current()) return;
      if (uncertain) onArchived(entry.id, 'unknown');
      setConfirm(null);
      setMessage(
        uncertain
          ? 'Could not confirm the change. Refresh reports and open the report again before continuing.'
          : err instanceof Error && err.message === "You do not have permission to change this report."
            ? err.message
            : "Could not confirm the change. Refresh reports before continuing.",
      );
      setRetry((value) => value + 1);
    } finally {
      if (current()) { operation.current = false; setPending(false); }
    }
  };
  const loadHistory = async (entry: SavedReportEntry, pageOffset = 0) => {
    const attempt = ++historyAttempt.current;
    setHistoryStatus("Loading versions…");
    try {
      const response = await apiFetch(
        `/api/war/reports/id/${encodeURIComponent(entry.id)}/history?limit=10&offset=${pageOffset}`,
      );
      const data = await response.json();
      if (!response.ok || !Array.isArray(data) || data.length > 10)
        throw new Error();
      if (historyAttempt.current === attempt) {
        setHistory({
          id: entry.id,
          rows: data,
          offset: pageOffset,
          more: response.headers.get("X-Has-More") === "true",
        });
        setHistoryStatus("");
      }
    } catch {
      if (historyAttempt.current === attempt)
        setHistoryStatus(
          "Could not load older versions. Select Versions to try again.",
        );
    }
  };
  return (
    <section
      className="theme-panel theme-panel-body space-y-4 min-w-0"
      aria-label="Saved report history"
    >
      <h2 className="theme-section-title">Saved reports</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="theme-field">
          Search saved reports
          <input
            type="search"
            className="input input-bordered min-h-11 w-full"
            value={search}
            maxLength={120}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className="theme-field">
          Sort reports
          <select
            className="select select-bordered min-h-11 w-full"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setOffset(0);
            }}
          >
            <option value="updated">Last updated</option>
            <option value="created">Created date</option>
            <option value="name">Name</option>
          </select>
        </label>
        <label className="theme-field">
          Sort direction
          <select
            className="select select-bordered min-h-11 w-full"
            value={direction}
            onChange={(e) => {
              setDirection(e.target.value);
              setOffset(0);
            }}
          >
            <option value="desc">Last to first</option>
            <option value="asc">First to last</option>
          </select>
        </label>
        <label className="theme-field">
          Show reports
          <select
            className="select select-bordered min-h-11 w-full"
            value={archived}
            onChange={(e) => {
              setArchived(e.target.value);
              setOffset(0);
            }}
          >
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All reports</option>
          </select>
        </label>
      </div>
      <p role="status" aria-live="polite">
        {status === "loading"
          ? "Loading saved reports…"
          : status === "error"
            ? "Saved reports could not be loaded."
            : entries.length
              ? `Reports ${offset + 1}–${offset + entries.length}`
              : "No saved reports match these filters."}
      </p>
      <button
        className="btn min-h-11 w-fit h-auto whitespace-normal max-w-full min-w-0"
        onClick={() => setRetry((value) => value + 1)}
        disabled={status === "loading" || pending}
      >
        Refresh reports
      </button>
      {message && <p role="status">{message}</p>}
      {status === "ready" && (
        <ul className="space-y-3">
          {entries.map((entry) => (
            <ReportHistoryRow
              key={entry.id}
              entry={entry}
              disabled={disabled || pending}
              onLoad={() => onLoad(entry)}
            >
              <div className="theme-actions flex flex-wrap gap-3">
                <button
                  className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
                  disabled={pending}
                  aria-label={`Versions of ${entry.name}`}
                  onClick={() => loadHistory(entry)}
                >
                  Versions
                </button>
                {canManage && entry.trust !== "legacy-unverified" &&
                  (confirm === entry.id ? (
                    <>
                      <span>
                        {entry.archived_at ? "Restore" : "Archive"} this report?
                      </span>
                      <button
                        className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
                        disabled={disabled || pending}
                        onClick={() => changeArchive(entry)}
                      >
                        Confirm {entry.archived_at ? "restore" : "archive"}
                      </button>
                      <button
                        className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
                        disabled={pending}
                        onClick={() => setConfirm(null)}
                      >
                        Keep report as is
                      </button>
                    </>
                  ) : (
                    <button
                      className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
                      disabled={disabled || pending}
                      aria-label={`${entry.archived_at ? "Restore" : "Archive"} ${entry.name}`}
                      onClick={() => setConfirm(entry.id)}
                    >
                      {entry.archived_at ? "Restore" : "Archive"}
                    </button>
                  ))}
              </div>
              {history?.id === entry.id && (
                <div className="space-y-2">
                  <ul>
                    {history.rows.map((row) => (
                      <li key={row.revision}>
                        <button
                          className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
                          disabled={disabled || pending}
                          onClick={() => onLoad(entry, row.revision)}
                        >
                          View version {row.revision} ·{" "}
                          {date(row.updated_at ?? row.created_at)}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-3">
                    <button
                      className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
                      disabled={history.offset === 0}
                      onClick={() =>
                        loadHistory(entry, Math.max(0, history.offset - 10))
                      }
                    >
                      Previous versions
                    </button>
                    <button
                      className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
                      disabled={!history.more}
                      onClick={() => loadHistory(entry, history.offset + 10)}
                    >
                      Older versions
                    </button>
                  </div>
                  <p>
                    Older versions cannot be changed. Open the latest report to manage payouts.
                  </p>
                </div>
              )}
            </ReportHistoryRow>
          ))}
        </ul>
      )}
      {historyStatus && <p role="status">{historyStatus}</p>}
      <nav className="flex flex-wrap gap-3" aria-label="Saved report pages">
        <button
          className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
          disabled={status === "loading" || offset === 0 || pending}
          onClick={() => setOffset((value) => Math.max(0, value - 25))}
        >
          Previous reports
        </button>
        <button
          className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
          disabled={status !== "ready" || !more || pending}
          onClick={() => setOffset((value) => value + 25)}
        >
          Next reports
        </button>
      </nav>
    </section>
  );
}
