import { useState } from 'react';
import { buildFinancialPayoutPlan } from '../../../../src/lib/payout-financial-plan';
import { PayoutPanel } from '../../../../src/components/war/PayoutPanel';
import type { MemberAttackMetrics, PayoutPlan } from '../../../../src/components/war/types';
const member = (id: number, name: string, shares: number): MemberAttackMetrics => ({ attackerId: id, member: name, rank: 'Member', total: 1, totalValid: 1, totalInvalid: 0, inside: 1, validOutside: 0, invalidOutside: 0, defensiveHosps: 0, defensiveRevives: 0, offensiveRevives: 0, validScore: 1, shareTier: '1.0x', deviationPct: 0, effectiveShares: shares, losses: 0 });
export const members = [member(1, 'Adolin', 1), member(2, 'Shallan', 1), member(3, 'Lift', 0)];
export default function Harness({ factionId, mode }: { factionId: number; mode: string }) {
  const legacy = mode === 'legacy' ? { budget: 5, distribution: [{ memberId: 1, member: 'Old name', shares: 1, amount: 10, enabled: true, paid: false }] } : undefined;
  const saved = mode === 'saved' ? buildFinancialPayoutPlan(factionId, members, { financial: { version: 1, grossCash: 1000, expensesCash: 100, raBasisPoints: factionId === 55523 ? 0 : 1000, factionBasisPoints: 2000 }, distribution: members.map(m => ({ memberId: m.attackerId, shares: m.effectiveShares, enabled: true, receivesBonus: m.attackerId === 3, bonusCash: m.attackerId === 3 ? 7 : 0 })) }, { id: 99, name: 'Synthetic leader' }, '2026-10-23T20:00:00Z') : undefined;
  const [payout, setPayout] = useState<PayoutPlan | undefined>(legacy ?? saved);
  const meta = { ourFactionId: factionId, opposingFactionName: 'Fixture enemy', factionMeanValidScore: 1, totalDefensiveHosps: 0, totalDefensiveRevives: 0, totalOffensiveRevives: 0 };
  return <PayoutPanel readOnly={mode === 'legacy'} members={members} meta={meta} reportName="Financial fixture" reportIdentity="financial-fixture"
    savedReport={{ reportId: '11111111-1111-4111-8111-111111111111', expectedReportRevision: 1 }} initialPayout={payout}
    onPayoutBegin={() => 1} onPayoutChange={change => { if (change.payout) setPayout(change.payout); }} />;
}
