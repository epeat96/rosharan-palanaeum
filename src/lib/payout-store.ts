import type { Pool } from 'pg';
import type { PayoutPlan } from '../components/war/types';
import { PayoutError } from './payout-service';
import { runDbTransaction } from './db-transaction';

export interface ExpectedPayoutReport { reportId: string; expectedReportRevision: number }

// Keep reads and writes on one connection. The row lock makes different-member
// confirmations see the previous commit, and jsonb_set preserves report metrics.
export async function updatePayoutLocked(
  pool: Pick<Pool, 'connect'>,
  name: string,
  factionId: number,
  mutate: (report: unknown) => PayoutPlan,
  expectedReport?: ExpectedPayoutReport,
): Promise<PayoutPlan> {
  return runDbTransaction(pool, async connection => {
    const result = await connection.query('SELECT id, revision, data, snapshot_trust, archived_at FROM reports WHERE name = $1 AND faction_id = $2 FOR UPDATE', [name, factionId]);
    if (!result.rows.length) throw new PayoutError(404, 'Report not found. Save the report before accepting payouts.');
    const row = result.rows[0];
    // Enforce immutability at storage, even if a caller supplies a mutation
    // callback that ignores the JSON provenance or payout service checks.
    if (row.snapshot_trust !== 'server-generated') throw new PayoutError(409, 'Historical legacy reports are read-only.');
    // Acceptance must bind the displayed saved snapshot, while this same row
    // lock also excludes report replacement. Payment revisions are independent.
    if (expectedReport && (row.id !== expectedReport.reportId || row.revision !== expectedReport.expectedReportRevision)) {
      throw new PayoutError(409, 'Report changed. Reload its latest saved revision before accepting payouts.');
    }
    // Trust comes from the server-owned column, never arbitrary legacy JSON.
    const payout = mutate({ ...row.data,
      provenance: { ...row.data?.provenance, trust: row.snapshot_trust === 'server-generated' ? 'server-generated' : 'legacy-unverified' },
      reportArchived: row.archived_at != null,
    });
    await connection.query("UPDATE reports SET data = jsonb_set(data, '{payout}', $3::jsonb, true) WHERE name = $1 AND faction_id = $2", [name, factionId, JSON.stringify(payout)]);
    return payout;
  });
}
