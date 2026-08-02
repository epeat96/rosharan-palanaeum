import type { ReportMeta } from './types';

function StatCard({ label, value, detail, icon }: { label: string; value: string; detail?: string; icon: string }) {
  return (
    <div className="stat-card rounded-lg p-4 text-center">
      <div className="text-2xl mb-1">{icon}</div>
      <div style={{ fontFamily: "'Cinzel', serif", fontSize: '1.4rem', fontWeight: 700, color: 'var(--gold-shine)' }}>
        {value}
      </div>
      <div style={{ fontFamily: "'Cinzel', serif", fontSize: '0.65rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--parchment-mid)', marginTop: '0.25rem' }}>
        {label}
      </div>
      {detail && (
        <div style={{ fontSize: '0.7rem', color: 'var(--gem-light)', marginTop: '0.25rem' }}>
          {detail}
        </div>
      )}
    </div>
  );
}

export function KpiTile({ meta }: { meta: ReportMeta }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
      <StatCard
        label="Faction Mean Valid Score"
        value={(meta.factionMeanValidScore ?? 0).toFixed(1)}
        icon="⚔️"
      />
      <StatCard
        label="Defensive Hosps"
        value={(meta.totalDefensiveHosps ?? 0).toLocaleString()}
        icon="🏥"
      />
      <StatCard
        label="Defensive Revives"
        value={(meta.totalDefensiveRevives ?? 0).toLocaleString()}
        icon="🛡️"
      />
      <StatCard
        label="Offensive Revives"
        value={(meta.totalOffensiveRevives ?? 0).toLocaleString()}
        icon="⚡"
      />
    </div>
  );
}
