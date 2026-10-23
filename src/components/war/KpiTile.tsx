import { Icon } from '../ui/Icon';
import type { ReportMeta } from './types';
import { WAR_CONFIG } from '../../lib/warConfig';
import { tableControlFocus } from '../../lib/table-accessibility-controls';

export function KpiTile({ meta }: { meta: ReportMeta }) {
  return (
    <div>
      <dl className="stats theme-panel-raised w-full">
        <div className="stat place-items-center sm:place-items-start">
          <div aria-hidden="true" className="stat-figure text-primary text-2xl"><Icon name="swords" /></div>
          <dt className="stat-title font-cinzel text-xs uppercase tracking-wider">Faction Mean Valid Score</dt>
          <dd className="stat-value text-primary text-2xl">{(meta.factionMeanValidScore ?? 0).toFixed(1)}</dd>
        </div>
        <div className="stat place-items-center sm:place-items-start">
          <div aria-hidden="true" className="stat-figure text-primary text-2xl"><Icon name="heart" /></div>
          <dt className="stat-title font-cinzel text-xs uppercase tracking-wider">Defensive Hospitalizations</dt>
          <dd className="stat-value text-primary text-2xl">{(meta.totalDefensiveHosps ?? 0).toLocaleString()}</dd>
        </div>
        <div className="stat place-items-center sm:place-items-start">
          <div aria-hidden="true" className="stat-figure text-primary text-2xl"><Icon name="shield" /></div>
          <dt className="stat-title font-cinzel text-xs uppercase tracking-wider">Defensive Revives</dt>
          <dd className="stat-value text-primary text-2xl">{(meta.totalDefensiveRevives ?? 0).toLocaleString()}</dd>
        </div>
        <div className="stat place-items-center sm:place-items-start">
          <div aria-hidden="true" className="stat-figure text-primary text-2xl"><Icon name="bolt" /></div>
          <dt className="stat-title font-cinzel text-xs uppercase tracking-wider">Offensive Revives</dt>
          <dd className="stat-value text-primary text-2xl">{(meta.totalOffensiveRevives ?? 0).toLocaleString()}</dd>
        </div>
      </dl>
      <details className="mt-2 rounded border border-base-content/10 bg-base-100">
        <summary className={`cursor-pointer min-h-11 p-3 text-sm ${tableControlFocus}`}>Score and faction metric definitions</summary>
        <div className="p-3 pt-0 text-sm space-y-2">
          <p>Faction Mean Valid Score divides the total score by all faction members in the report, including members with zero points; it is zero when the total score is zero. This mean determines each member’s score-based share tier.</p>
          <p>Valid Score weights inside attacks × {WAR_CONFIG.weights.inside}, valid outside attacks × {WAR_CONFIG.weights.validOutside}, defensive revives × {WAR_CONFIG.weights.defensiveRevive}, offensive revives × {WAR_CONFIG.weights.offensiveRevive}, and defensive hospitalizations × {WAR_CONFIG.weights.defensiveHosp}.</p>
          <p>Defensive Hospitalizations counts hospitalizations of our own faction members. Defensive Revives counts successful revives within our faction. Offensive Revives counts successful revives of targets outside our faction.</p>
        </div>
      </details>
    </div>
  );
}
