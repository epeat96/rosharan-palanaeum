import React, { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../lib/api-client";
import {
  formatWarControlsUTC,
  type WarControlsSource,
} from "../../lib/war-controls-state";
interface Preview {
  scope: { factionId: number; from: number; to: number };
  counts: { attacks: number; revives: number };
  confirmation: string;
}
export function DeleteScopePreview({ preview }: { preview: Preview }) {
  return (
    <div className="space-y-2" role="status">
      <p>
        Your faction ·{" "}
        {formatWarControlsUTC(preview.scope.from)} to{" "}
        {formatWarControlsUTC(preview.scope.to)}
      </p>
      <p>
        {preview.counts.attacks} attacks and {preview.counts.revives} revives
        will be removed from your faction’s imported data.
      </p>
      <p>
        Shared events and older data may stay visible. Saved reports and accepted payouts are kept.
      </p>
    </div>
  );
}
export function RawDataDangerZone({
  resolveSource,
  scopeKey,
  disabled,
  onDeleted,
}: {
  resolveSource: () => Promise<WarControlsSource>;
  scopeKey: string;
  disabled: boolean;
  onDeleted: () => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const generation = useRef(0);
  const inFlight = useRef(false);
  useEffect(() => {
    generation.current++;
    setPreview(null);
    setConfirmation("");
  }, [scopeKey]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  const run = async (action: "preview" | "clear") => {
    if (inFlight.current || disabled) return;
    if (action === "clear" && (!preview || confirmation !== "DELETE")) return;
    inFlight.current = true;
    setPending(true);
    setMessage("");
    const attempt = generation.current;
    try {
      const scope =
        action === "preview" ? await resolveSource() : preview!.scope;
      const response = await apiFetch("/api/war/clear", {
        method: "POST",
        body: JSON.stringify({
          action,
          from: scope.from,
          to: scope.to,
          ...(action === "clear"
            ? { confirmation: preview!.confirmation }
            : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          response.status === 403
            ? "You do not have permission to remove data."
            : "Could not confirm removal. Preview again before trying again.",
        );
      if (generation.current !== attempt) return;
      if (action === "preview") {
        setPreview(data);
        setConfirmation("");
      } else {
        setPreview(null);
        setConfirmation("");
        setMessage(
          `Removed ${data.removed.attacks} attacks and ${data.removed.revives} revives from your faction’s imported data. Shared events may stay visible.`,
        );
        onDeleted();
      }
    } catch (error) {
      if (generation.current === attempt) {
        setPreview(null);
        setConfirmation("");
        setMessage(
          error instanceof Error && error.message === "You do not have permission to remove data."
            ? error.message
            : "Could not confirm removal. Preview again before trying again.",
        );
      }
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };
  return (
    <section
      className="theme-panel border border-error/50 p-4 space-y-3"
      aria-label="Danger area"
    >
      <h2 className="font-cinzel text-error">
        Remove imported data
      </h2>
      <p>
        Remove data for your faction in the chosen TCT dates. Preview it first. This cannot be undone.
      </p>
      <button
        className="btn btn-outline min-h-11 h-auto whitespace-normal max-w-full min-w-0"
        disabled={disabled || pending}
        onClick={() => run("preview")}
      >
        Preview data removal
      </button>
      {preview && (
        <>
          <DeleteScopePreview preview={preview} />
          <label className="flex flex-col gap-1">
            Type DELETE to remove this data
            <input
              className="input input-bordered min-h-11 w-full"
              autoComplete="off"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              disabled={disabled || pending}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              className="btn btn-error min-h-11 h-auto whitespace-normal max-w-full min-w-0"
              disabled={disabled || pending || confirmation !== "DELETE"}
              onClick={() => run("clear")}
            >
              Remove previewed data
            </button>
            <button
              className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
              disabled={pending}
              onClick={() => {
                setPreview(null);
                setConfirmation("");
              }}
            >
              Keep data
            </button>
          </div>
        </>
      )}
      {message && (
        <p role="status" aria-live="polite">
          {message}
        </p>
      )}
    </section>
  );
}
