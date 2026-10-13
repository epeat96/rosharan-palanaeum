import type { Pool } from 'pg';
import type { PayoutPlan } from '../components/war/types';
import { PayoutError } from './payout-service';
import { runDbTransaction } from './db-transaction';

// Keep reads and writes on one connection. The row lock makes different-member
// confirmations see the previous commit, and jsonb_set preserves report metrics.
export async function updatePayoutLocked(
  pool: Pick<Pool, 'connect'>,
  name: string,
  factionId: number,
  mutate: (report: unknown) => PayoutPlan,
): Promise<PayoutPlan> {
  return runDbTransaction(pool, async connection => {
    const result = await connection.query('SELECT data FROM reports WHERE name = $1 AND faction_id = $2 FOR UPDATE', [name, factionId]);
    if (!result.rows.length) throw new PayoutError(404, 'Report not found. Save the report before accepting payouts.');
    const payout = mutate(result.rows[0].data);
    await connection.query("UPDATE reports SET data = jsonb_set(data, '{payout}', $3::jsonb, true) WHERE name = $1 AND faction_id = $2", [name, factionId, JSON.stringify(payout)]);
    return payout;
  });
}
