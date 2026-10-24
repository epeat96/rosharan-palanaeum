import React, { useEffect, useState } from "react";
import { apiFetch } from "../../lib/api-client";
import {
  formatWarControlsUTC,
  type WarControlsSource,
} from "../../lib/war-controls-state";

type Kind = "attacks" | "revives";
type Row = Record<string, unknown>;
const columns: Record<Kind, { key: string; label: string }[]> = {
  attacks: [
    { key: "started", label: "Time (TCT)" },
    { key: "attacker_name", label: "Attacker" },
    { key: "defender_name", label: "Defender" },
    { key: "result", label: "Result" },
    { key: "chain", label: "Chain" },
    { key: "respect_gain", label: "Respect" },
  ],
  revives: [
    { key: "timestamp", label: "Time (TCT)" },
    { key: "reviver_name", label: "Reviver" },
    { key: "target_name", label: "Target" },
    { key: "target_faction_name", label: "Target faction" },
    { key: "result", label: "Result" },
    { key: "success_chance", label: "Chance %" },
  ],
};
export function RawEventRows({ kind, rows }: { kind: Kind; rows: Row[] }) {
  return (
    <div
      className="overflow-x-auto max-w-full"
      role="region"
      aria-label={`${kind === "attacks" ? "Attacks" : "Revives"}, scroll to see all columns`}
      tabIndex={0}
    >
      <table className="table table-sm">
        <caption className="sr-only">
          {kind === "attacks" ? "Attacks" : "Revives"}, oldest first
        </caption>
        <thead>
          <tr>
            {columns[kind].map((col) => (
              <th scope="col" key={col.key}>
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 50).map((row) => (
            <tr key={String(row.id)} data-event-id={String(row.id)}>
              {columns[kind].map((col) => (
                <td key={col.key}>
                  {col.key === "started" || col.key === "timestamp"
                    ? formatWarControlsUTC(Number(row[col.key]))
                    : String(row[col.key] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function RawEventsPanel({
  source,
}: {
  source: WarControlsSource | null;
}) {
  const [kind, setKind] = useState<Kind>("attacks");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [page, setPage] = useState<{
    rows: Row[];
    nextCursor: string | null;
  } | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (search.trim() === query) return;
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setCursors([null]);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, query]);
  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    setStatus("loading");
    setPage(null);
    const params = new URLSearchParams({
      kind,
      from: String(source.from),
      to: String(source.to),
      limit: "50",
      q: query,
    });
    const cursor = cursors.at(-1);
    if (cursor) params.set("cursor", cursor);
    void apiFetch(`/api/war/raw-events?${params}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data.rows) || data.rows.length > 50)
          throw new Error();
        if (!controller.signal.aborted) {
          setPage(data);
          setStatus("ready");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("error");
      });
    return () => controller.abort();
  }, [source?.from, source?.to, kind, query, cursors, retry]);
  if (!source)
    return (
      <p role="status">
        Attack and revive details are not available for this report.
      </p>
    );
  return (
    <section
      className="card bg-base-300 border border-base-content/10 p-4 min-w-0 space-y-4"
      aria-label="Attack and revive details"
    >
      <h3 className="font-cinzel text-primary">Attack and revive details</h3>
      <p className="text-sm">
        Details for the report’s dates. Imports and removals can change these details. Saved reports stay the same.
      </p>
      <div
        role="group"
        aria-label="Event type"
        className="flex flex-wrap gap-2"
      >
        {(["attacks", "revives"] as Kind[]).map((value) => (
          <button
            type="button"
            className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
            aria-pressed={kind === value}
            key={value}
            onClick={() => {
              setKind(value);
              setCursors([null]);
            }}
          >
            {value === "attacks" ? "Attacks" : "Revives"}
          </button>
        ))}
      </div>
      <label className="flex flex-col gap-1">
        Search events
        <input
          type="search"
          value={search}
          maxLength={120}
          className="input input-bordered min-h-11 w-full"
          onChange={(e) => setSearch(e.target.value)}
          aria-describedby="raw-search-help"
        />
      </label>
      <p id="raw-search-help" className="text-sm">
        Search by name, faction or result. Oldest events appear first.
      </p>
      <div role="status" aria-live="polite">
        {status === "loading"
          ? "Loading events…"
          : status === "error"
            ? "Could not load events."
            : `${page?.rows.length ?? 0} events shown`}
      </div>
      {status === "error" && (
        <button
          className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
          onClick={() => setRetry((value) => value + 1)}
        >
          Retry events
        </button>
      )}
      {status === "ready" &&
        (page?.rows.length ? (
          <RawEventRows kind={kind} rows={page.rows} />
        ) : (
          <p>No events match these filters.</p>
        ))}
      <nav aria-label="Event pages" className="flex flex-wrap gap-2">
        <button
          className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
          disabled={status === "loading" || cursors.length === 1}
          onClick={() => setCursors((values) => values.slice(0, -1))}
        >
          Previous events
        </button>
        <button
          className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
          disabled={status !== "ready" || !page?.nextCursor}
          onClick={() => {
            if (page?.nextCursor)
              setCursors((values) => [...values, page.nextCursor]);
          }}
        >
          Next events
        </button>
      </nav>
    </section>
  );
}
