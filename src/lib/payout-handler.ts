import type { PayoutPlan } from '../components/war/types';
import { applyPayoutMutation, PayoutError, type PayoutActor } from './payout-service';

// Matches the Rosharan faction/leadership policy without changing getUserAuth.
const ROSHARAN_FACTIONS = [55523, 53765, 56416];
type UpdatePayout = (name: string, factionId: number, mutate: (report: unknown) => PayoutPlan) => Promise<PayoutPlan>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export function createPayoutHandler(
  authenticate: (request: Request) => Promise<PayoutActor | null>,
  update: UpdatePayout,
  now = () => new Date().toISOString(),
) {
  return async (request: Request): Promise<Response> => {
    try {
      const actor = await authenticate(request);
      if (!actor) throw new PayoutError(401, 'Sign in to manage payouts.');
      if (!ROSHARAN_FACTIONS.includes(actor.factionId) || !['Leader', 'Co-leader'].includes(actor.position)) throw new PayoutError(403, 'Only Rosharan faction leadership may manage payouts.');
      let body: any;
      try { body = await request.json(); } catch { throw new PayoutError(400, 'Invalid JSON request.'); }
      if (!body || typeof body !== 'object' || typeof body.name !== 'string' || !body.name.trim()) throw new PayoutError(400, 'A saved report name is required.');
      const payout = await update(body.name, actor.factionId, report => applyPayoutMutation(report, body, actor, now()));
      return json({ ok: true, payout });
    } catch (error) {
      if (error instanceof PayoutError) return json({ error: error.message }, error.status);
      return json({ error: 'Payout could not be saved. Retry or reload the report.' }, 500);
    }
  };
}
