import React, { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../lib/api-client";
import {
  formatWarControlsUTC,
  type WarControlsSource,
} from "../../lib/war-controls-state";
interface ImportStage {
  status: string;
  pages: number;
  rows: number;
  inserted: number;
  duplicates: number;
  checkpoint: number | null;
  updatedAt: number;
  error: string | null;
}
export interface ImportJob {
  id: string;
  status: string;
  from: number;
  to: number;
  factionId: number;
  createdAt: number;
  updatedAt: number;
  cancelRequested: boolean;
  partial: boolean;
  stages: { attacks: ImportStage; revives: ImportStage };
}
const active = (job: ImportJob | null) =>
  Boolean(job && ["queued", "running"].includes(job.status));
export function ImportJobDetails({ job }: { job: ImportJob }) {
  return (
    <div
      className="space-y-2 break-words"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <p>
        Import {job.id}: {job.status}
        {job.cancelRequested ? " · Cancellation requested" : ""}
      </p>
      <p className="text-sm">
        Faction {job.factionId} · {formatWarControlsUTC(job.from)} to{" "}
        {formatWarControlsUTC(job.to)}
      </p>
      {(["attacks", "revives"] as const).map((kind) => (
        <p key={kind}>
          {kind === "attacks" ? "Attacks" : "Revives"}:{" "}
          {job.stages[kind].status} · {job.stages[kind].pages} pages ·{" "}
          {job.stages[kind].rows} rows seen · {job.stages[kind].inserted}{" "}
          persisted · {job.stages[kind].duplicates} duplicates
          {job.stages[kind].error ? ` · ${job.stages[kind].error}` : ""}
        </p>
      ))}
      <p className="text-sm">
        Last update: {new Date(job.updatedAt).toISOString()}{" "}
        {job.partial
          ? "· Partial data is retained. A report may contain incomplete stages."
          : ""}
      </p>
      {job.status === "cancelled" && (
        <p>
          Cancellation stops future work; confirmed persisted rows remain
          available.
        </p>
      )}
    </div>
  );
}
export function ImportJobsPanel({
  resolveSource,
  disabled,
  onBusyChange,
}: {
  resolveSource: () => Promise<WarControlsSource>;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const [job, setJob] = useState<ImportJob | null>(null);
  const [connected, setConnected] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [reconnect, setReconnect] = useState(0);
  const alive = useRef(true);
  const operation = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    onBusyChange(pending || active(job));
  }, [pending, job?.status, onBusyChange]);
  useEffect(() => {
    const controller = new AbortController();
    setConnected(false);
    void apiFetch("/api/war/import-jobs", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok)
          throw new Error(
            "Import history unavailable. Reconnect before starting an import.",
          );
        const data = await response.json();
        if (!Array.isArray(data.jobs))
          throw new Error("Import history unavailable.");
        if (!controller.signal.aborted) {
          setJob(
            data.jobs.find((item: ImportJob) => active(item)) ??
              data.jobs[0] ??
              null,
          );
          setConnected(true);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, [reconnect]);
  useEffect(() => {
    if (!active(job) || !connected) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const response = await apiFetch(
          `/api/war/import-jobs/${encodeURIComponent(job!.id)}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!data.job) throw new Error();
        if (!controller.signal.aborted) {
          setJob(data.job);
          setError("");
        }
      } catch {
        if (!controller.signal.aborted)
          setError(
            "Progress connection interrupted. The server job may still be running; reconnect to check it.",
          );
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, 2000);
    };
    timer = setTimeout(poll, 1000);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [job?.id, job?.status, connected]);
  const mutate = async (action: "start" | "cancel" | "attacks" | "revives") => {
    if (operation.current) return;
    operation.current = true;
    setPending(true);
    setError("");
    try {
      const source = action === "start" ? await resolveSource() : null;
      const endpoint =
        action === "start"
          ? "/api/war/import-jobs"
          : `/api/war/import-jobs/${encodeURIComponent(job!.id)}/${action === "cancel" ? "cancel" : "retry"}`;
      const response = await apiFetch(endpoint, {
        method: "POST",
        body: JSON.stringify(
          action === "start"
            ? { from: source!.from, to: source!.to }
            : action === "cancel"
              ? {}
              : { stage: action },
        ),
      });
      const data = await response.json();
      if (!response.ok || !data.job)
        throw new Error(
          data.error ||
            "Import outcome is unconfirmed. Reconnect before retrying.",
        );
      if (alive.current) {
        setJob(data.job);
        setConnected(true);
      }
    } catch (err) {
      if (alive.current) {
        setError(
          err instanceof Error
            ? err.message
            : "Import outcome is unconfirmed. Reconnect to check it.",
        );
        setConnected(false);
      }
    } finally {
      operation.current = false;
      if (alive.current) setPending(false);
    }
  };
  return (
    <section className="theme-panel space-y-3" aria-label="Import progress">
      <h3 className="font-cinzel text-primary">Import data</h3>
      <p className="text-sm">
        Import runs on the server. Reloading reconnects to your existing job; it
        does not start another import.
      </p>
      {!connected && !error && (
        <p role="status">Reconnecting to import history…</p>
      )}
      {job && <ImportJobDetails job={job} />}
      {error && <p role="alert">{error}</p>}
      <div className="theme-actions flex flex-wrap gap-2">
        <button
          className="btn btn-primary min-h-11 h-auto whitespace-normal max-w-full min-w-0"
          disabled={disabled || pending || !connected || active(job)}
          onClick={() => mutate("start")}
        >
          {pending ? "Updating import…" : "Fetch Data"}
        </button>
        <button
          className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
          disabled={pending}
          onClick={() => setReconnect((value) => value + 1)}
        >
          Reconnect import
        </button>
        {active(job) && (
          <button
            className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
            disabled={pending || job?.cancelRequested || !connected}
            onClick={() => mutate("cancel")}
          >
            Cancel import
          </button>
        )}
        {job &&
          !active(job) &&
          (["attacks", "revives"] as const)
            .filter((kind) =>
              ["failed", "cancelled"].includes(job.stages[kind].status),
            )
            .map((kind) => (
              <button
                key={kind}
                className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
                disabled={pending || !connected || disabled}
                onClick={() => mutate(kind)}
              >
                Retry {kind} only
              </button>
            ))}
      </div>
    </section>
  );
}
