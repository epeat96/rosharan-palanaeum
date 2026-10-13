import type { APIRoute } from 'astro';
import { sql } from 'drizzle-orm';
import { db } from '../../../lib/db';
import { attacks } from '../../../lib/schema';
import { createImportHandler } from '../../../lib/import-handler';

interface TornAttack {
  id: number;
  code?: string;
  started?: number;
  ended?: number;
  attacker?: {
    id?: number;
    name?: string;
    level?: number;
    faction?: { id?: number; name?: string };
  };
  defender?: {
    id?: number;
    name?: string;
    level?: number;
    faction?: { id?: number; name?: string };
  };
  result?: string;
  respect_gain?: number;
  respect_loss?: number;
  chain?: number;
  is_interrupted?: boolean;
  is_stealthed?: boolean;
  is_raid?: boolean;
  is_ranked_war?: boolean;
  modifiers?: {
    fair_fight?: number;
    war?: number;
    retaliation?: number;
    group?: number;
    overseas?: number;
    chain?: number;
    warlord?: number;
  };
  finishing_hit_effects?: unknown[];
}

function flattenAttackToDrizzle(a: TornAttack) {
  const attacker = a.attacker ?? {};
  const attFac = attacker.faction ?? {};
  const defender = a.defender ?? {};
  const defFac = defender.faction ?? {};
  const mods = a.modifiers ?? {};

  return {
    id: a.id,
    code: a.code ?? null,
    started: a.started ?? null,
    ended: a.ended ?? null,
    attacker_id: attacker.id ?? null,
    attacker_name: attacker.name ?? null,
    attacker_level: attacker.level ?? null,
    attacker_faction_id: attFac.id ?? null,
    attacker_faction_name: attFac.name ?? null,
    defender_id: defender.id ?? null,
    defender_name: defender.name ?? null,
    defender_level: defender.level ?? null,
    defender_faction_id: defFac.id ?? null,
    defender_faction_name: defFac.name ?? null,
    result: a.result ?? null,
    respect_gain: a.respect_gain ?? null,
    respect_loss: a.respect_loss ?? null,
    chain: a.chain ?? null,
    is_interrupted: a.is_interrupted ?? false,
    is_stealthed: a.is_stealthed ?? false,
    is_raid: a.is_raid ?? false,
    is_ranked_war: a.is_ranked_war ?? false,
    mod_fair_fight: mods.fair_fight ?? null,
    mod_war: mods.war ?? null,
    mod_retaliation: mods.retaliation ?? null,
    mod_group: mods.group ?? null,
    mod_overseas: mods.overseas ?? null,
    mod_chain: mods.chain ?? null,
    mod_warlord: mods.warlord ?? null,
    finishing_hit_effects: a.finishing_hit_effects ?? [],
  };
}

const handleImport = createImportHandler({
  endpoint: 'attacks',
  mapRow: flattenAttackToDrizzle,
  insertBatch: (values, remainingTime) => db.transaction(async tx => {
    await tx.execute(sql`select set_config('statement_timeout', ${String(remainingTime())}, true)`);
    return tx.insert(attacks).values(values).onConflictDoNothing().returning({ id: attacks.id });
  }),
});

export const POST: APIRoute = ({ request }) => handleImport(request);
