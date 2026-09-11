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
      <div className="card bg-base-300 border border-base-content/10 p-6 rounded-lg mt-8 text-center text-success">
        <h3 className="font-['Cinzel',serif] text-base md:text-lg font-bold text-error uppercase tracking-wider mb-4">
          ☠️ Hits Fed to Enemy
        </h3>
        No members fed hits to the enemy! 🎉
      </div>
    );
  }

  const height = Math.max(200, filteredMembers.length * 36);

  return (
    <div className="card bg-base-300 border border-base-content/10 p-3 sm:p-4 shadow-md mt-8">
      <h3 className="font-['Cinzel',serif] text-base md:text-lg font-bold text-error uppercase tracking-wider mb-4">
        ☠️ Hits Fed to Enemy
      </h3>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart layout="vertical" data={filteredMembers} margin={{ top: 10, right: 10, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#444" horizontal={false} />
          <XAxis type="number" stroke="#888" />
          <YAxis dataKey="member" type="category" width={80} stroke="#888" tick={{ fontSize: 11 }} />
          <Tooltip contentStyle={{ backgroundColor: '#1f2937', borderColor: '#374151' }} />
          <Bar dataKey="losses" name="Hits Fed" fill="#f87171" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
