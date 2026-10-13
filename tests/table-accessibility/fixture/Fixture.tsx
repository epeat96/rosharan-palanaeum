import { useEffect, useState } from 'react';
import AttacksTable from '../../../src/components/war/AttacksTable';
import { RevivesTable } from '../../../src/components/war/RevivesTable';
import { KpiTile } from '../../../src/components/war/KpiTile';
import type { MemberAttackMetrics, MemberReviveMetrics } from '../../../src/components/war/types';

const attacks: MemberAttackMetrics[] = ['Zeta', 'Alpha', 'Beta'].map((member, index) => ({
  attackerId: index + 1, member, rank: 'Knight', total: index + 1, totalValid: index + 1,
  totalInvalid: 0, inside: index + 1, validOutside: 0, invalidOutside: 0,
  defensiveHosps: 0, defensiveRevives: 0, offensiveRevives: 0, validScore: index + 1,
  shareTier: '1.0x', deviationPct: 0, effectiveShares: 1, losses: 0,
}));
const revives: MemberReviveMetrics[] = attacks.map((member, index) => ({
  reviverId: member.attackerId, member: member.member, total: index + 1,
  successful: index + 1, failed: 0, offensive: index + 1, defensive: 0, avgChancePct: 90,
}));

export default function Fixture() {
  const [empty, setEmpty] = useState(false);
  const [exports, setExports] = useState(0);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return <>
    <button type="button" disabled={!ready} className="btn min-h-11" onClick={() => setEmpty(value => !value)}>Toggle empty fixture</button>
    <p aria-live="polite">Fixture exports: {exports}</p>
    <KpiTile meta={{ ourFactionId: 1, opposingFactionName: 'Disposable', factionMeanValidScore: 2,
      totalDefensiveHosps: 0, totalDefensiveRevives: 0, totalOffensiveRevives: 6 }} />
    <section id="attacks" className="my-6" aria-label="Attack fixture">
      <AttacksTable members={empty ? [] : attacks} onExportCsv={() => setExports(value => value + 1)} />
    </section>
    <section id="revives" className="my-6" aria-label="Revive fixture">
      <RevivesTable members={empty ? [] : revives} onExportCsv={() => setExports(value => value + 1)} />
    </section>
  </>;
}
