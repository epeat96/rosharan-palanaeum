import type { ReportMeta } from './types';

export function KpiTile({ meta }: { meta: ReportMeta }) {
  return (
    <div className="stats stats-vertical sm:stats-horizontal shadow-xl w-full mb-8 bg-base-300 border border-base-content/10">
      <div className="stat place-items-center sm:place-items-start">
        <div className="stat-figure text-2xl">⚔️</div>
        <div className="stat-title font-['Cinzel',serif] text-xs uppercase tracking-wider">Faction Mean Valid Score</div>
        <div className="stat-value text-primary text-2xl">{(meta.factionMeanValidScore ?? 0).toFixed(1)}</div>
      </div>
      <div className="stat place-items-center sm:place-items-start">
        <div className="stat-figure text-2xl">🏥</div>
        <div className="stat-title font-['Cinzel',serif] text-xs uppercase tracking-wider">Defensive Hosps</div>
        <div className="stat-value text-primary text-2xl">{(meta.totalDefensiveHosps ?? 0).toLocaleString()}</div>
      </div>
      <div className="stat place-items-center sm:place-items-start">
        <div className="stat-figure text-2xl">🛡️</div>
        <div className="stat-title font-['Cinzel',serif] text-xs uppercase tracking-wider">Defensive Revives</div>
        <div className="stat-value text-primary text-2xl">{(meta.totalDefensiveRevives ?? 0).toLocaleString()}</div>
      </div>
      <div className="stat place-items-center sm:place-items-start">
        <div className="stat-figure text-2xl">⚡</div>
        <div className="stat-title font-['Cinzel',serif] text-xs uppercase tracking-wider">Offensive Revives</div>
        <div className="stat-value text-primary text-2xl">{(meta.totalOffensiveRevives ?? 0).toLocaleString()}</div>
      </div>
    </div>
  );
}
