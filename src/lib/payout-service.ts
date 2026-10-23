import { buildFinancialPayoutPlan } from './payout-financial-plan';
import { PayoutCalculationError } from './payout-financial-input';
import type { PayoutPlan, PayoutRow } from '../components/war/types';

export class PayoutError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export interface PayoutActor { id: number; name: string; factionId: number; position: string }
const reject = (message: string): never => { throw new PayoutError(400, message); };
export const isPayoutInteger = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

export function applyPayoutMutation(report: any, body: any, actor: PayoutActor, at: string): PayoutPlan {
  if (report?.meta?.ourFactionId !== actor.factionId) throw new PayoutError(403, 'Report belongs to another faction.');
  if (report.provenance?.trust !== 'server-generated') throw new PayoutError(409, 'Historical legacy reports are read-only.');
  if (body.action === 'accept') {
    if (report.reportArchived === true) throw new PayoutError(409, 'Restore this archived report before accepting a new payout.');
    if (report.payout) throw new PayoutError(409, 'This payout plan is already accepted and frozen. Reload the report.');
    if (body.financial !== undefined) {
      try { return buildFinancialPayoutPlan(report.meta.ourFactionId, report.attacks?.members ?? [], body, actor, at); }
      catch (error) { if (error instanceof PayoutCalculationError) reject(error.message); throw error; }
    }
    if (!isPayoutInteger(body.budget) || !isPayoutInteger(body.remainder)) reject('Budget and remainder must be nonnegative safe integers.');
    if (!Array.isArray(body.distribution)) reject('Distribution must be an array.');
    const eligible = new Map<number, string>((report.attacks?.members ?? [])
      .filter((m: any) => Number.isFinite(m.effectiveShares) && m.effectiveShares > 0)
      .map((m: any) => [m.attackerId, m.member]));
    const seen = new Set<number>(); let total = 0;
    const distribution: PayoutRow[] = body.distribution.map((r: any) => {
      if (!r || !isPayoutInteger(r.memberId) || !eligible.has(r.memberId) || seen.has(r.memberId)) reject('Recipients must be unique eligible report members.');
      seen.add(r.memberId);
      if (!isPayoutInteger(r.amount) || typeof r.enabled !== 'boolean' || typeof r.shares !== 'number' || !Number.isFinite(r.shares) || r.shares < 0 || r.shares > 2) reject('Invalid amount, enabled flag, or shares.');
      if ((!r.enabled && r.amount !== 0) || r.paid === true) reject('Disabled members must receive zero; drafts cannot mark payments paid.');
      total += r.amount;
      if (!Number.isSafeInteger(total) || total > body.budget) reject('Allocated amount exceeds the budget.');
      return { memberId: r.memberId, member: eligible.get(r.memberId)!, shares: r.shares, amount: r.amount, enabled: r.enabled, paid: false, paymentRevision: 0, paymentHistory: [] };
    });
    if (body.remainder !== body.budget - total) reject('Allocated amount plus explicit remainder must equal the budget.');
    return { budget: body.budget, remainder: body.remainder, distribution, acceptedBy: actor.name, acceptedById: actor.id, acceptedAt: at };
  }
  if (!['confirm', 'correct'].includes(body.action)) reject('Unknown payout action.');
  const plan: PayoutPlan = report.payout;
  if (!plan || !Array.isArray(plan.distribution)) throw new PayoutError(409, 'Accept a payout plan first.');
  // Legacy plans predate validation. Do not authorize payments from an invalid
  // stored plan; historical metadata remains intact for manual review.
  if (!isPayoutInteger(plan.budget)) reject('Stored payout budget is invalid.');
  let allocated = 0; const recipients = new Set<number>();
  for (const recipient of plan.distribution) {
    if (!recipient || !isPayoutInteger(recipient.memberId) || recipients.has(recipient.memberId) || !isPayoutInteger(recipient.amount) || typeof recipient.enabled !== 'boolean' || (!recipient.enabled && recipient.amount !== 0)) reject('Stored payout allocations are invalid.');
    recipients.add(recipient.memberId); allocated += recipient.amount;
    if (!Number.isSafeInteger(allocated) || allocated > plan.budget) reject('Stored payout exceeds its accepted budget.');
  }
  if (plan.remainder !== undefined && (!isPayoutInteger(plan.remainder) || plan.remainder !== plan.budget - allocated)) reject('Stored payout remainder does not reconcile.');
  const index = plan.distribution.findIndex(r => r.memberId === body.memberId);
  if (index < 0) reject('Recipient not found in accepted payout.');
  const row = plan.distribution[index];
  if (!row.enabled || !isPayoutInteger(row.amount) || row.amount <= 0) reject('Only enabled positive payouts can be confirmed or corrected.');
  if (!isPayoutInteger(body.expectedRevision) || body.expectedRevision !== (row.paymentRevision ?? 0)) throw new PayoutError(409, 'Payment status changed. Reload the report before retrying.');
  if ((body.action === 'confirm' && row.paid) || (body.action === 'correct' && !row.paid)) throw new PayoutError(409, 'Payment status already changed. Reload the report.');
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (body.action === 'correct' && (!reason || reason.length > 500)) reject('A correction reason of 1–500 characters is required.');
  const event = { action: body.action as 'confirm' | 'correct', actorId: actor.id, actor: actor.name, at, ...(body.action === 'correct' ? { reason } : {}) };
  const updated: PayoutRow = { ...row, paid: body.action === 'confirm', paymentRevision: (row.paymentRevision ?? 0) + 1, paymentHistory: [...(row.paymentHistory ?? []), event] };
  if (body.action === 'confirm') Object.assign(updated, { paidBy: actor.name, paidById: actor.id, paidAt: at });
  return { ...plan, distribution: plan.distribution.map((r, i) => i === index ? updated : r) };
}
