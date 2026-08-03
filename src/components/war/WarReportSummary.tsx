import React, { useCallback } from 'react';
import type { ReportData } from './types';
import { KpiTile } from './KpiTile';
import { DeviationChart } from './DeviationChart';
import AttacksTable from './AttacksTable';
import { PayoutPanel } from './PayoutPanel';
import { RevivesTable } from './RevivesTable';
import { LossesChart } from './LossesChart';

export interface WarReportSummaryProps {
  report: ReportData;
  reportName: string | null;
}

export function WarReportSummary({ report, reportName }: WarReportSummaryProps) {
  const exportAttacksCsv = useCallback(() => {
    const headers = [
      'Member', 'Rank', 'Total', 'Inside', 'Valid Outside', 'Invalid Outside',
      'Defensive Hosps', 'Defensive Revives', 'Offensive Revives', 'Valid Score',
      'Share Tier', 'Deviation %', 'Effective Shares', 'Losses'
    ].join(',');

    const rows = report.attacks.members.map(m => [
      `"${m.member}"`,
      `"${m.rank}"`,
      m.total,
      m.inside,
      m.validOutside,
      m.invalidOutside,
      m.defensiveHosps,
      m.defensiveRevives,
      m.offensiveRevives,
      m.validScore.toFixed(1),
      m.shareTier,
      m.deviationPct,
      m.effectiveShares,
      m.losses
    ].join(','));

    const csvContent = "data:text/csv;charset=utf-8," + [headers, ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `war_attacks_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [report.attacks.members]);

  const exportRevivesCsv = useCallback(() => {
    const headers = [
      'Member', 'Total Revives', 'Successful Revives', 'Offensive Revives',
      'Defensive Revives', 'Failed Revives', 'Avg Chance %'
    ].join(',');

    const rows = report.revives.members.map(m => [
      `"${m.member}"`,
      m.total,
      m.successful,
      m.offensive,
      m.defensive,
      m.failed,
      m.avgChancePct
    ].join(','));

    const csvContent = "data:text/csv;charset=utf-8," + [headers, ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `war_revives_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [report.revives.members]);

  return (
    <div className="space-y-8">
      <KpiTile meta={report.meta} />
      
      {report.attacks.members.length > 0 && (
        <DeviationChart members={report.attacks.members} meta={report.meta} />
      )}

      <div className="gem-divider" />
      
      <section>
        <AttacksTable members={report.attacks.members} onExportCsv={exportAttacksCsv} />
      </section>

      <div className="gem-divider" />

      <section>
        <PayoutPanel members={report.attacks.members} meta={report.meta} reportName={reportName} initialPayout={report.payout} />
      </section>

      <div className="gem-divider" />

      <section>
        <RevivesTable members={report.revives.members} onExportCsv={exportRevivesCsv} />
      </section>

      <div className="gem-divider" />

      <section>
        <LossesChart members={report.attacks.members} />
      </section>
    </div>
  );
}
