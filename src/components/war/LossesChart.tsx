import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import type { MemberAttackMetrics } from './types';

interface LossesChartProps {
  members: MemberAttackMetrics[];
}

export function LossesChart({ members }: LossesChartProps) {
  const filteredMembers = members.filter((m) => m.losses > 0).sort((a, b) => b.losses - a.losses);

  if (filteredMembers.length === 0) {
    return (
      <div className="stat-card p-4 rounded-lg mt-8 text-center text-emerald-400">
        <h3 className="text-xl mb-4" style={{ fontFamily: "'Cinzel', serif", color: 'var(--red-alert, #f87171)' }}>
          ☠️ Hits Fed to Enemy
        </h3>
        No members fed hits to the enemy! 🎉
      </div>
    );
  }

  const height = Math.max(200, filteredMembers.length * 36);

  return (
    <div className="stat-card p-4 rounded-lg mt-8">
      <h3 className="text-xl mb-4" style={{ fontFamily: "'Cinzel', serif", color: 'var(--red-alert, #f87171)' }}>
        ☠️ Hits Fed to Enemy
      </h3>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart layout="vertical" data={filteredMembers} margin={{ top: 10, right: 30, left: 20, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#444" horizontal={false} />
          <XAxis type="number" stroke="#888" />
          <YAxis dataKey="member" type="category" width={100} stroke="#888" />
          <Tooltip contentStyle={{ backgroundColor: '#1f2937', borderColor: '#374151' }} />
          <Bar dataKey="losses" name="Hits Fed" fill="#f87171" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
