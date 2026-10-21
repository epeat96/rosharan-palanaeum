import {
  readWarControlsSource,
  type WarControlsSource,
} from "../../lib/war-controls-state";
export function sourceFromReport(data: unknown): WarControlsSource | null {
  if (!data || typeof data !== "object") return null;
  const report = data as {
    warResult?: unknown;
    provenance?: {
      version?: unknown;
      from?: unknown;
      to?: unknown;
      warId?: unknown;
      outcome?: unknown;
    };
  };
  const p = report.provenance;
  if (p)
    return readWarControlsSource({
      warControlsSource: {
        version: p.version,
        from: p.from,
        to: p.to,
        warId: p.warId == null ? null : String(p.warId),
        warResult: report.warResult ?? p.outcome,
      },
    });
  return readWarControlsSource(data);
}
