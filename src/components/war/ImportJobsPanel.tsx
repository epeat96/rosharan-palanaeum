import { IMPORT_POLL_INTERVAL_MS } from "../../lib/import-pacing";
import { usePageReady } from '../../lib/use-page-ready';
import React, { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../lib/api-client";
import type { WarControlsSource } from "../../lib/war-controls-state";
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
const progressLabel = (status: string) => ({
  pending: "Waiting",
  queued: "Waiting",
  running: "Loading…",
  completed: "Ready",
  failed: "Needs retry",
  cancelled: "Stopped",
}[status] ?? "Waiting");
const importHelp = (error: string) => {
  if (/session|credential|sign in|expired|revoked|authorized/i.test(error))
    return "Sign in again before trying again.";
  if (/permission|key/i.test(error))
    return "Check your Torn key permissions before trying again.";
  if (/rate limit|cooldown/i.test(error))
    return "Torn is busy. Try again later.";
  return "Try again when you are ready.";
};
export function ImportJobDetails({ job }: { job: ImportJob }) {
  return (
    <div
      className="space-y-2 break-words"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <p>
        {job.cancelRequested && active(job)
          ? "Stopping import…"
          : job.status === "completed"
            ? "Data ready. Load Report to see it."
            : job.status === "failed"
              ? "Import needs a retry."
              : job.status === "cancelled"
                ? "Import stopped. Saved data is still available."
                : job.status === "running"
                  ? "Loading war data…"
                  : "Waiting to import…"}
      </p>
      {(["attacks", "revives"] as const).map((kind) => (
        <div
          key={kind}
          role="group"
          aria-label={`${kind === "attacks" ? "Attacks" : "Revives"} progress`}
        >
          {kind === "attacks" ? "Attacks" : "Revives"}:{" "}
          {progressLabel(job.stages[kind].status)}
          {job.stages[kind].error ? ` · ${importHelp(job.stages[kind].error!)}` : ""}
        </div>
      ))}
      {job.partial && <p className="text-sm">Some data is saved. Retry to finish the import.</p>}
    </div>
  );
}
export function ImportJobsPanel({
  resolveSource,
  identityKey,
  isIdentityCurrent,
  disabled,
  onBusyChange,
}: {
  resolveSource: () => Promise<WarControlsSource>;
  identityKey: string | null;
  isIdentityCurrent: (identity: string) => boolean;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const [job, setJob] = useState<ImportJob | null>(null);
  const [connected, setConnected] = useState(false);
  const [initialSettled, setInitialSettled] = useState(false);
  usePageReady('war-imports', initialSettled);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [reconnect, setReconnect] = useState(0);
  const alive = useRef(true);
  const operation = useRef(0);
  const mutating = useRef(false);
  const scope = useRef(identityKey);
  scope.current = identityKey;
  const currentJob = useRef(job);
  currentJob.current = job;
  useEffect(() => {
    alive.current = true;
    const revoke = () => {
      scope.current = null;
      operation.current++;
      mutating.current = false;
      setPending(false);
      setConnected(false);
      setJob(null);
    };
    window.addEventListener?.("rosharan_session_changed", revoke);
    return () => {
      alive.current = false;
      operation.current++;
      window.removeEventListener?.("rosharan_session_changed", revoke);
    };
  }, []);
  useEffect(() => {
    onBusyChange(Boolean(identityKey) && (pending || active(job)));
  }, [pending, job?.status, identityKey, onBusyChange]);
  useEffect(() => {
    const controller = new AbortController();
    setConnected(false);
    setJob(null);
    setPending(false);
    operation.current++;
    mutating.current = false;
    if (!identityKey) return () => controller.abort();
    const current = () => alive.current && !controller.signal.aborted &&
      scope.current === identityKey && isIdentityCurrent(identityKey);
    void apiFetch("/api/war/import-jobs", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok)
          throw new Error(
            "Could not check imports. Select Check import to try again.",
          );
        const data = await response.json();
        if (!Array.isArray(data.jobs))
          throw new Error("Could not check imports. Select Check import to try again.");
        if (current()) {
          setJob(
            data.jobs.find((item: ImportJob) =>
              item.factionId === Number(identityKey.split(":")[1]) && active(item)) ??
              data.jobs.find((item: ImportJob) =>
                item.factionId === Number(identityKey.split(":")[1])) ??
              null,
          );
          setConnected(true);
          setError("");
        }
      })
      .catch(() => {
        if (current()) setError("Could not check imports. Select Check import to try again.");
      })
      // Only the finite reconnect request participates; live polling below does not.
      .finally(() => { if (current()) setInitialSettled(true); });
    return () => controller.abort();
  }, [reconnect, identityKey]);
  useEffect(() => {
    if (!identityKey || !active(job) || !connected) return;
    const controller = new AbortController();
    const current = () => alive.current && !controller.signal.aborted &&
      scope.current === identityKey && isIdentityCurrent(identityKey);
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      let nextPollMs = IMPORT_POLL_INTERVAL_MS;
      try {
        const response = await apiFetch(
          `/api/war/import-jobs/${encodeURIComponent(job!.id)}`,
          { signal: controller.signal },
        );
        if (!response.ok) {
          // Fresh progress proofs share the owner budget. Honor a bounded server
          // cooldown instead of spending another proof on every normal tick.
          const retryAfter = response.headers.get("Retry-After");
          const seconds = retryAfter && /^\d+$/.test(retryAfter)
            ? Math.min(3600, Math.max(1, Number(retryAfter))) : 60;
          nextPollMs = Math.max(IMPORT_POLL_INTERVAL_MS, seconds * 1000);
          throw new Error();
        }
        const data = await response.json();
        if (!data.job) throw new Error();
        if (current()) {
          setJob(data.job);
          setError("");
        }
      } catch {
        nextPollMs = Math.max(nextPollMs, 60_000);
        if (current())
          setError(
            "Could not check progress. The import may still be running. Select Check import.",
          );
      }
      if (current()) timer = setTimeout(poll, nextPollMs);
    };
    timer = setTimeout(poll, IMPORT_POLL_INTERVAL_MS);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [job?.id, job?.status, connected, identityKey]);
  // A captured handler may be invoked again after an uncertain write settled.
  // Only the render that observed the current operation may begin another one.
  const observedOperation = operation.current;
  const mutate = async (action: "start" | "cancel" | "attacks" | "revives") => {
    if (
      !alive.current || !identityKey || scope.current !== identityKey || !isIdentityCurrent(identityKey) ||
      disabled || operation.current !== observedOperation || mutating.current || pending || !connected ||
      (action === "start"
        ? active(currentJob.current)
        : !job || currentJob.current?.id !== job.id ||
          job.factionId !== Number(identityKey.split(":")[1]))
    ) return;
    mutating.current = true;
    const attempt = ++operation.current;
    const current = () => alive.current && scope.current === identityKey &&
      isIdentityCurrent(identityKey) && operation.current === attempt;
    setPending(true);
    setError("");
    try {
      const source = action === "start" ? await resolveSource() : null;
      if (!current()) return;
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
          response.status === 401
            ? "Sign in again, then select Check import."
            : response.status === 403
              ? "You do not have permission to import data."
              : response.status === 429
                ? "Torn is busy. Wait a minute, then select Check import."
                : "Could not confirm the import. Select Check import before trying again.",
        );
      if (current()) {
        setJob(data.job);
        setConnected(true);
      }
    } catch (err) {
      if (current()) {
        setError(
          err instanceof Error && [
            "Sign in again, then select Check import.",
            "You do not have permission to import data.",
            "Torn is busy. Wait a minute, then select Check import.",
          ].includes(err.message)
            ? err.message
            : "Could not confirm the import. Select Check import before trying again.",
        );
        setConnected(false);
      }
    } finally {
      if (current()) {
        mutating.current = false;
        setPending(false);
      }
    }
  };
  return (
    <section
      className="theme-panel theme-panel-body space-y-4 min-w-0"
      aria-label="Import progress"
    >
      <h2 id="war-import-heading" className="theme-section-title">
        2. Import data if needed
      </h2>
      {!connected && !error && (
        <p role="status">Checking imports…</p>
      )}
      {connected && !job && (
        <p role="status">
          No recent import. Fetch Data to add war data, or Load Report to view saved data.
        </p>
      )}
      {job && <ImportJobDetails job={job} />}
      {error && <p role="alert">{error}</p>}
      <div className="theme-actions flex flex-wrap gap-3">
        <button
          className="btn btn-primary min-h-11 h-auto whitespace-normal max-w-full min-w-0"
          disabled={!identityKey || disabled || mutating.current || pending || !connected || active(job)}
          onClick={() => mutate("start")}
        >
          {pending ? "Updating import…" : "Fetch Data"}
        </button>
        <button
          className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
          disabled={pending}
          onClick={() => setReconnect((value) => value + 1)}
        >
          Check import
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
                Retry {kind}
              </button>
            ))}
      </div>
    </section>
  );
}
