import React, { useCallback } from 'react';
import type { ReportData } from './types';
import { KpiTile } from './KpiTile';
import { DeviationChart } from './DeviationChart';
import AttacksTable from './AttacksTable';
import { PayoutPanel } from './PayoutPanel';
import { RevivesTable } from './RevivesTable';
import { LossesChart } from './LossesChart';
import { downloadCsv } from '../../lib/csv-export';
import { buildWarCsvExport } from '../../lib/csv-war-report';
import type { PayoutChange, PayoutOrigin } from '../../lib/payout-client';

export interface WarReportSummaryProps {
  report: ReportData;
  reportName: string | null;
  reportIdentity?: string;
  payoutRequiresReload?: boolean;
  payoutPending?: boolean;
  onPayoutBegin?: (origin: PayoutOrigin) => number | undefined;
  onPayoutChange?: (change: PayoutChange) => void;
}

export function WarReportSummary({ report, reportName, reportIdentity, payoutRequiresReload, payoutPending, onPayoutBegin, onPayoutChange }: WarReportSummaryProps) {
  const exportAttacksCsv = useCallback(() => {
    const { blob, filename } = buildWarCsvExport(report, reportName, 'attacks');
    downloadCsv(blob, filename);
  }, [report, reportName]);

  const exportRevivesCsv = useCallback(() => {
    const { blob, filename } = buildWarCsvExport(report, reportName, 'revives');
    downloadCsv(blob, filename);
  }, [report, reportName]);

  return (
    <div className="space-y-8">
      <KpiTile meta={report.meta} />
      
      {report.attacks.members.length > 0 && (
        <DeviationChart members={report.attacks.members} meta={report.meta} />
      )}

      <div className="divider" />
      
      <section>
        <AttacksTable members={report.attacks.members} onExportCsv={exportAttacksCsv} />
      </section>

      <div className="divider" />

      <section>
        <PayoutPanel key={reportIdentity ?? reportName ?? 'live'} members={report.attacks.members} meta={report.meta} reportName={reportName} initialPayout={report.payout}
          reportIdentity={reportIdentity} payoutRequiresReload={payoutRequiresReload} payoutPending={payoutPending} onPayoutBegin={onPayoutBegin} onPayoutChange={onPayoutChange} />
      </section>

      <div className="divider" />

      <section>
        <RevivesTable members={report.revives.members} onExportCsv={exportRevivesCsv} />
      </section>

      <div className="divider" />

      <section>
        <LossesChart members={report.attacks.members} />
      </section>
    </div>
  );
}
