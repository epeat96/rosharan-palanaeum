import AttacksTable from '../../src/components/war/AttacksTable';
import { RevivesTable } from '../../src/components/war/RevivesTable';
import { KpiTile } from '../../src/components/war/KpiTile';
import { DeviationChart } from '../../src/components/war/DeviationChart';
import { LossesChart } from '../../src/components/war/LossesChart';
import { PayoutPanel } from '../../src/components/war/PayoutPanel';
import RosterView from '../../src/components/RosterView';
import AdminPanel from '../../src/components/AdminPanel';
import type { MemberAttackMetrics } from '../../src/components/war/types';
const members: MemberAttackMetrics[] = [{ attackerId: 100, member: 'Kaladin Stormblessed', rank: 'Member', total: 12, totalValid: 10, totalInvalid: 2, inside: 8, validOutside: 2, invalidOutside: 2, defensiveHosps: 1, defensiveRevives: 2, offensiveRevives: 1, validScore: 12, shareTier: '1.0x', deviationPct: 20, effectiveShares: 1, losses: 2 }];
const meta = { ourFactionId: 55523, opposingFactionName: 'Fixture enemy', factionMeanValidScore: 10, totalDefensiveHosps: 1, totalDefensiveRevives: 2, totalOffensiveRevives: 1 };
export default function Harness({ payout = 'draft' }: { payout?: string }) {
 const initialPayout = payout === 'draft' ? undefined : {budget: 1000, distribution: [{memberId:100,member:members[0].member,shares:1,amount:1000,enabled:true,paid:payout==='paid',paidBy:payout==='paid'?'Synthetic leader':undefined,paidAt:payout==='paid'?'2026-10-21T00:00:00Z':undefined}]};
 return <div className="space-y-6">
  <KpiTile meta={meta} />
  <AttacksTable members={members} onExportCsv={() => {}} />
  <RevivesTable onExportCsv={() => {}} members={[{ reviverId: 100, member: members[0].member, total: 4, successful: 3, failed: 1, offensive: 1, defensive: 2, avgChancePct: 80 }]} />
  <DeviationChart members={members} meta={meta} /><LossesChart members={members} />
  <PayoutPanel members={members} meta={meta} reportName="Synthetic report" savedReport={{reportId:"11111111-1111-4111-8111-111111111111",expectedReportRevision:1}} initialPayout={initialPayout} />
  <section aria-label="Roster fixture"><h2>Roster</h2><RosterView /></section>
  <section aria-label="Admin fixture"><h2>Permissions</h2><AdminPanel /></section>
  <section className="theme-panel p-4" aria-label="Contrast fixtures"><h2>Status patterns</h2>
   <span className="badge badge-secondary">Secondary badge</span><span className="badge badge-error">Error badge</span>
   <div className="alert alert-secondary">Secondary alert</div><div className="alert alert-error">Error alert</div>
   <div className="theme-status bg-error/10 text-error">Payout error overlay</div>
   <p className="text-base-content/40">Evidence timestamp 2026-10-21</p>
   <button disabled className="btn btn-primary">Disabled action</button>
  </section>
  <button id="last-control" className="btn btn-primary">Last control</button>
 </div>;
}
