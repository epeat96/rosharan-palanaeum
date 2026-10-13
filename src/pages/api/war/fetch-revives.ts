import type { APIRoute } from 'astro';
import { sql } from 'drizzle-orm';
import { db } from '../../../lib/db';
import { revives } from '../../../lib/schema';
import { createImportHandler } from '../../../lib/import-handler';

interface TornRevive {
  id: number;
  timestamp?: number;
  reviver?: {
    id?: number;
    name?: string;
    skill?: number;
    faction?: { id?: number; name?: string };
  };
  target?: {
    id?: number;
    name?: string;
    hospital_reason?: string;
    early_discharge?: boolean;
    last_action?: number;
    online_status?: string;
    faction?: { id?: number; name?: string };
  };
  success_chance?: number;
  result?: string;
}

function flattenReviveToDrizzle(r: TornRevive) {
  const reviver = r.reviver ?? {};
  const revFac = reviver.faction ?? {};
  const target = r.target ?? {};
  const tgtFac = target.faction ?? {};

  return {
    id: r.id,
    timestamp: r.timestamp ?? null,
    reviver_id: reviver.id ?? null,
    reviver_name: reviver.name ?? null,
    reviver_faction_id: revFac.id ?? null,
    reviver_faction_name: revFac.name ?? null,
    reviver_skill: reviver.skill ?? null,
    target_id: target.id ?? null,
    target_name: target.name ?? null,
    target_faction_id: tgtFac.id ?? null,
    target_faction_name: tgtFac.name ?? null,
    target_hospital_reason: target.hospital_reason ?? null,
    target_early_discharge: target.early_discharge ?? false,
    target_last_action: target.last_action ?? null,
    target_online_status: target.online_status ?? null,
    success_chance: r.success_chance ?? null,
    result: r.result ?? null,
  };
}

const handleImport = createImportHandler({
  endpoint: 'revives',
  mapRow: flattenReviveToDrizzle,
  insertBatch: (values, remainingTime) => db.transaction(async tx => {
    await tx.execute(sql`select set_config('statement_timeout', ${String(remainingTime())}, true)`);
    return tx.insert(revives).values(values).onConflictDoNothing().returning({ id: revives.id });
  }),
});

export const POST: APIRoute = ({ request }) => handleImport(request);
