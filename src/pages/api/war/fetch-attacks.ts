import type { APIRoute } from 'astro';
import { getPool, initSchema } from '../../../lib/db';
import {
  getNextUrl,
  isExhausted,
  getFromParam,
  sleep,
  REQUEST_DELAY,
} from '../../../lib/torn-pagination';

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

const UPSERT_SQL = `
INSERT INTO attacks (
  id, code, started, ended,
  attacker_id, attacker_name, attacker_level,
  attacker_faction_id, attacker_faction_name,
  defender_id, defender_name, defender_level,
  defender_faction_id, defender_faction_name,
  result, respect_gain, respect_loss, chain,
  is_interrupted, is_stealthed, is_raid, is_ranked_war,
  mod_fair_fight, mod_war, mod_retaliation, mod_group,
  mod_overseas, mod_chain, mod_warlord,
  finishing_hit_effects
) VALUES (
  $1, $2, $3, $4,
  $5, $6, $7, $8, $9,
  $10, $11, $12, $13, $14,
  $15, $16, $17, $18,
  $19, $20, $21, $22,
  $23, $24, $25, $26, $27, $28, $29,
  $30
)
ON CONFLICT (id) DO NOTHING;
`;

function flattenAttack(a: TornAttack): unknown[] {
  const attacker = a.attacker ?? {};
  const attFac = attacker.faction ?? {};
  const defender = a.defender ?? {};
  const defFac = defender.faction ?? {};
  const mods = a.modifiers ?? {};

  return [
    a.id,
    a.code ?? null,
    a.started ?? null,
    a.ended ?? null,
    attacker.id ?? null,
    attacker.name ?? null,
    attacker.level ?? null,
    attFac.id ?? null,
    attFac.name ?? null,
    defender.id ?? null,
    defender.name ?? null,
    defender.level ?? null,
    defFac.id ?? null,
    defFac.name ?? null,
    a.result ?? null,
    a.respect_gain ?? null,
    a.respect_loss ?? null,
    a.chain ?? null,
    a.is_interrupted ?? false,
    a.is_stealthed ?? false,
    a.is_raid ?? false,
    a.is_ranked_war ?? false,
    mods.fair_fight ?? null,
    mods.war ?? null,
    mods.retaliation ?? null,
    mods.group ?? null,
    mods.overseas ?? null,
    mods.chain ?? null,
    mods.warlord ?? null,
    JSON.stringify(a.finishing_hit_effects ?? []),
  ];
}

export const POST: APIRoute = async ({ request }) => {
  // Auth
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('ApiKey ')) {
    return new Response(JSON.stringify({ error: 'Missing API key' }), { status: 401 });
  }
  const apiKey = authHeader.replace('ApiKey ', '').trim();

  // Body
  let from: number, to: number;
  try {
    const body = await request.json();
    from = body.from;
    to = body.to;
    if (!from || !to || from >= to) throw new Error('Invalid range');
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid body. Expected { from, to }' }), { status: 400 });
  }

  try {
    await initSchema();
    const pool = getPool();

    let url = `https://api.torn.com/v2/faction/attacks?filters=outgoing&limit=100&sort=ASC&from=${from}&to=${to}&key=${apiKey}`;
    let page = 0;
    let totalInserted = 0;

    while (url) {
      page++;
      const resp = await fetch(url);
      if (!resp.ok) {
        return new Response(JSON.stringify({ error: `Torn API returned ${resp.status}` }), { status: 502 });
      }

      const data = await resp.json();
      if (data.error) {
        return new Response(JSON.stringify({ error: data.error.error || 'Torn API error' }), { status: 502 });
      }

      const attacks: TornAttack[] = data.attacks ?? [];

      // Upsert each attack
      for (const attack of attacks) {
        try {
          await pool.query(UPSERT_SQL, flattenAttack(attack));
          totalInserted++;
        } catch {
          // Skip duplicates / errors on individual rows
        }
      }

      // Pagination
      const nextUrl = getNextUrl(data);
      if (!nextUrl) break;

      // Append API key if missing
      let fullNextUrl = nextUrl;
      if (!fullNextUrl.includes('key=')) {
        fullNextUrl += (fullNextUrl.includes('?') ? '&' : '?') + `key=${apiKey}`;
      }

      if (isExhausted(fullNextUrl, to)) break;
      if (url === fullNextUrl) break;

      const nextFrom = getFromParam(fullNextUrl);
      const currFrom = getFromParam(url);
      if (nextFrom !== null && currFrom !== null && nextFrom === currFrom) break;

      url = fullNextUrl;
      await sleep(REQUEST_DELAY);
    }

    return new Response(JSON.stringify({ ok: true, pages: page, inserted: totalInserted }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};
