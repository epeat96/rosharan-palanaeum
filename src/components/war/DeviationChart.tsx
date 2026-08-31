import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import type { MemberAttackMetrics, ReportMeta } from './types';

interface DeviationChartProps {
  members: MemberAttackMetrics[];
  meta: ReportMeta;
}

export const DeviationChart: React.FC<DeviationChartProps> = ({ members, meta }) => {
  const data = members
    .filter((m) => m.validScore > 0)
    .map((m) => {
      const mean = meta.factionMeanValidScore;
      const totalInsideScore = m.inside * 1;
      const totalValidOutsideScore = m.validOutside * 1;
      const totalReviveScore = (m.defensiveRevives * 1) + (m.offensiveRevives * 3);
      const totalScore = m.validScore;

      let insideDeviation = 0;
      let validHitsDeviation = 0;
      let reviveDeviation = 0;

      if (totalScore > 0) {
        const proportionInside = totalInsideScore / totalScore;
        const proportionOutside = totalValidOutsideScore / totalScore;
        const proportionRevive = totalReviveScore / totalScore;

        insideDeviation = totalInsideScore - mean * proportionInside;
        validHitsDeviation = totalValidOutsideScore - mean * proportionOutside;
        reviveDeviation = totalReviveScore - mean * proportionRevive;
      }

      return {
        member: m.member,
        insideDeviation,
        validHitsDeviation,
        reviveDeviation,
        validScore: m.validScore,
      };
    })
    .sort((a, b) => b.validScore - a.validScore);

  const height = Math.max(300, data.length * 36);

  return (
    <div className="stat-card p-4 rounded-lg mb-8">
      <ResponsiveContainer width="100%" height={height}>
        <BarChart layout="vertical" data={data} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#444" horizontal={false} />
          <XAxis type="number" stroke="#888" />
          <YAxis dataKey="member" type="category" width={100} stroke="#888" />
          <Tooltip contentStyle={{ backgroundColor: '#1f2937', borderColor: '#374151' }} />
          <Legend />
          <ReferenceLine x={0} stroke="#666" />
          <Bar dataKey="insideDeviation" name="Inside Hit Dev." stackId="dev" fill="#f59e0b" />
          <Bar dataKey="validHitsDeviation" name="Outside Hit Dev." stackId="dev" fill="#38bdf8" />
          <Bar dataKey="reviveDeviation" name="Revive Dev." stackId="dev" fill="#34d399" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};
