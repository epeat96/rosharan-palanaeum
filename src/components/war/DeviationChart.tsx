import { Icon } from '../ui/Icon';
import React from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid, ReferenceLine } from 'recharts';
import type { MemberAttackMetrics, ReportMeta } from './types';
import { scoreDeviation } from '../../lib/chart-score-contributions';
import { chartColors, chartGridColor, chartTooltipStyle, chartTooltipTextStyle } from '../../lib/chart-theme';

interface DeviationChartProps {
  members: MemberAttackMetrics[];
  meta: ReportMeta;
}

const components = [
  { key: 'inside', label: 'Inside hits', color: chartColors.gold },
  { key: 'validOutside', label: 'Outside hits', color: chartColors.teal },
  { key: 'defensiveRevives', label: 'Defensive revives', color: chartColors.success },
  { key: 'offensiveRevives', label: 'Offensive revives', color: 'var(--color-secondary)' },
  { key: 'defensiveHosps', label: 'Defensive hospitalizations', color: 'var(--color-warning)' },
] as const;

export const DeviationChart: React.FC<DeviationChartProps> = ({ members, meta }) => {
  const mean = meta.factionMeanValidScore ?? 0;
  const data = members.map(m => {
    const deviation = scoreDeviation(m, mean);
    return { ...m, ...deviation };
  }).sort((a, b) => b.validScore - a.validScore);
  const hasAdjustment = data.some(m => m.reportedScoreAdjustment !== 0);
  const hasMeanReference = data.some(m => m.segments.meanReference !== 0);

  if (data.length === 0) {
    return (
      <div className="theme-panel-raised p-6 text-center text-base-content/60">
        <h3 className="font-['Cinzel',serif] text-base md:text-lg font-bold text-primary uppercase tracking-wider mb-2">
          <Icon name="chart" /> Score Deviation from Faction Mean
        </h3>
        No score deviation data available yet.
      </div>
    );
  }

  const height = Math.max(350, data.length * 36 + 100);
  return (
    <div className="theme-panel-raised p-3 sm:p-4">
      <h3 className="font-['Cinzel',serif] text-base md:text-lg font-bold text-primary uppercase tracking-wider mb-2"><Icon name="chart" /> Score Deviation from Faction Mean</h3>
      <p className="text-sm text-base-content/80 mb-4">
        Faction mean: {mean.toFixed(1)} score points. Current scoring averages all faction members in the report,
        including zero-score members (0 when everyone scores 0). Saved reports retain their original mean.
        Bars show score minus mean in points; percentage deviation is (score − mean) / mean × 100 (0% when the mean is 0).
        The mean is allocated across weighted contributions in proportion to each member’s score.
        Zero-score members use a separate mean reference.
      </p>
      {hasAdjustment && <p className="text-sm text-warning mb-3">Stored score adjustment reconciles saved scores with the current scoring weights.</p>}
      <div aria-hidden="true">
        <ResponsiveContainer width="100%" height={height}>
          <BarChart accessibilityLayer={false} layout="vertical" data={data} margin={{ top: 10, right: 15, left: 0, bottom: 15 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} horizontal={false} />
            <XAxis tick={{ fontSize: 12 }} type="number" stroke={chartColors.text} height={45} label={{ value: 'Deviation (score points)', position: 'insideBottom', offset: -5, fill: chartColors.text, fontSize: 12 }} />
            <YAxis dataKey="member" type="category" width={90} stroke={chartColors.text} tick={{ fontSize: 12 }} />
            <Tooltip formatter={value => typeof value === 'number' ? `${value.toFixed(1)} pts` : value}
              contentStyle={chartTooltipStyle} labelStyle={chartTooltipTextStyle} itemStyle={chartTooltipTextStyle}
              cursor={{ fill: chartGridColor }} />
            <Legend />
            <ReferenceLine x={0} stroke={chartColors.text} />
            {components.map(c => <Bar key={c.key} dataKey={`segments.${c.key}`} name={c.label} stackId="dev" fill={c.color} />)}
            {hasAdjustment && <Bar dataKey="segments.reportedScoreAdjustment" name="Stored score adjustment" stackId="dev" fill={chartColors.error} />}
            {hasMeanReference && <Bar dataKey="segments.meanReference" name="Zero-score mean reference" stackId="dev" fill="var(--color-accent)" />}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-4">
        <summary className="cursor-pointer text-primary font-semibold py-2">View score and deviation data table</summary>
        <div className="overflow-x-auto mt-3" tabIndex={0} role="region" aria-label="Score and deviation data">
          <table className="table table-sm">
            <caption className="text-left text-sm text-base-content/80 pb-2">Score contributions / deviation contributions in points. Total deviation equals valid score minus faction mean.</caption>
            <thead><tr>
              <th scope="col">Member</th>
              {components.map(c => <th key={c.key} scope="col">{c.label} (score / dev pts)</th>)}
              {hasAdjustment && <th scope="col">Stored score adjustment (score / dev pts)</th>}
              {hasMeanReference && <th scope="col">Mean reference (dev pts)</th>}
              <th scope="col">Valid score (pts)</th><th scope="col">Deviation (pts)</th><th scope="col">Deviation (%)</th>
            </tr></thead>
            <tbody>{data.map(m => <tr key={m.attackerId}>
              <th scope="row">{m.member}</th>
              {components.map(c => <td key={c.key}>{m.contributions[c.key].toFixed(1)} / {m.segments[c.key].toFixed(1)}</td>)}
              {hasAdjustment && <td>{m.reportedScoreAdjustment.toFixed(1)} / {m.segments.reportedScoreAdjustment.toFixed(1)}</td>}
              {hasMeanReference && <td>{m.segments.meanReference.toFixed(1)}</td>}
              <td>{m.validScore.toFixed(1)}</td><td>{m.deviationPoints.toFixed(1)}</td><td>{m.deviationPct.toFixed(1)}%</td>
            </tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
};
