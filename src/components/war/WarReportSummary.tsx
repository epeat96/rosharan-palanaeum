import React, { useCallback } from "react";
import type { ExpectedPayoutReport } from '../../lib/payout-store';
import type { ReportData } from "./types";
import { KpiTile } from "./KpiTile";
import { ReportCharts } from "./ReportCharts";
import AttacksTable from "./AttacksTable";
import { PayoutPanel } from "./PayoutPanel";
import { RevivesTable } from "./RevivesTable";
import { downloadCsv } from "../../lib/csv-export";
import { buildWarCsvExport } from "../../lib/csv-war-report";
import type { PayoutChange, PayoutOrigin } from "../../lib/payout-client";
import { ReportFactions } from './ReportFactions';

export interface WarReportSummaryProps {
  canManagePayouts?: boolean;
  permissionsPending?: boolean;
  report: ReportData;
  reportName: string | null;
  reportIdentity?: string;
  savedReport?: ExpectedPayoutReport;
  payoutRequiresReload?: boolean;
  payoutPending?: boolean;
  onPayoutBegin?: (origin: PayoutOrigin) => number | undefined;
  onPayoutChange?: (change: PayoutChange) => void;
}

export function WarReportSummary({
  report,
  canManagePayouts,
  permissionsPending,
  reportName,
  reportIdentity,
  savedReport,
  payoutRequiresReload,
  payoutPending,
  onPayoutBegin,
  onPayoutChange,
}: WarReportSummaryProps) {
  const exportAttacksCsv = useCallback(() => {
    const { blob, filename } = buildWarCsvExport(report, reportName, "attacks");
    downloadCsv(blob, filename);
  }, [report, reportName]);

  const exportRevivesCsv = useCallback(() => {
    const { blob, filename } = buildWarCsvExport(report, reportName, "revives");
    downloadCsv(blob, filename);
  }, [report, reportName]);

  return (
    <div className="space-y-8">
      <section className="theme-panel-raised rounded-lg p-4" aria-label="Report factions">
        <ReportFactions identity={report.meta} />
      </section>
      <KpiTile meta={report.meta} />

      {report.attacks.members.length > 0 && (
        <ReportCharts members={report.attacks.members} meta={report.meta} />
      )}

      <div className="divider" />

      <section id="war-report-members" tabIndex={-1} className="war-section-target" aria-label="Report members">
        <AttacksTable
          members={report.attacks.members}
          onExportCsv={exportAttacksCsv}
        />
      </section>

      <div className="divider" />

      <section id="war-report-payouts" tabIndex={-1} className="war-section-target" aria-label="Report payouts">
        <PayoutPanel
          key={reportIdentity ?? reportName ?? "live"}
          canManage={canManagePayouts}
          permissionsPending={permissionsPending}
          readOnly={report.report?.trust === "legacy-unverified"}
          members={report.attacks.members}
          meta={report.meta}
          reportName={reportName}
          initialPayout={report.payout}
          reportIdentity={reportIdentity}
          savedReport={savedReport}
          payoutRequiresReload={payoutRequiresReload}
          payoutPending={payoutPending}
          onPayoutBegin={onPayoutBegin}
          onPayoutChange={onPayoutChange}
        />
      </section>

      <div className="divider" />

      <section id="war-report-revives" tabIndex={-1} className="war-section-target" aria-label="Report revives">
        <RevivesTable
          members={report.revives.members}
          onExportCsv={exportRevivesCsv}
        />
      </section>
    </div>
  );
}
