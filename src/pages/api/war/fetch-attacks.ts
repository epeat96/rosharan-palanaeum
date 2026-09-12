import type { APIRoute } from 'astro';
import { db } from '../../../lib/db';
import { attacks } from '../../../lib/schema';
import { fetchTornApi } from '../../../lib/torn-api';
import { getFactionId } from '../../../lib/auth';
import {
  getNextUrl,
  isExhausted,
  getFromParam,
  sleep,
  REQUEST_DELAY,
} from '../../../lib/torn-pagination';

const ALLOWED_FACTION_IDS = [55523, 53765, 56416];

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

export const POST: APIRoute = async ({ request }) => {
  // Auth — verify key exists and belongs to an allowed faction
  const apiKey = request.headers.get('X-Torn-ApiKey');
  if (!apiKey) {
    return new Response(JSON.stringify({ error: 'Missing or invalid X-Torn-ApiKey header' }), { status: 401 });
  }

  const factionId = await getFactionId(request);
  if (!factionId || !ALLOWED_FACTION_IDS.includes(factionId)) {
    return new Response(JSON.stringify({ error: 'Unauthorized: not a member of an allowed faction' }), { status: 403 });
  }

  // Body — strictly validate from and to as positive integers
  let from: number, to: number;
  try {
    const body = await request.json();
    from = body.from;
    to = body.to;
    if (
      typeof from !== 'number' ||
      typeof to !== 'number' ||
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from <= 0 ||
      to <= 0 ||
      from >= to
    ) {
      throw new Error('Invalid range');
    }
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid body. Expected { from, to } as integers with from < to' }), { status: 400 });
  }

  try {
    const searchParams = new URLSearchParams({
      limit: '100',
      sort: 'ASC',
      from: String(from),
      to: String(to),
      key: apiKey,
    });
    let url = `https://api.torn.com/v2/faction/attacks?${searchParams.toString()}`;
    let page = 0;
    let totalInserted = 0;

    while (url) {
      page++;
      const resp = await fetchTornApi(url);
      if (!resp.ok) {
        return new Response(JSON.stringify({ error: `Torn API returned ${resp.status}` }), { status: 502 });
      }

      const data = await resp.json();
      if (data.error) {
        return new Response(JSON.stringify({ error: data.error.error || 'Torn API error' }), { status: 502 });
      }

      const tornAttacks: TornAttack[] = data.attacks ?? [];

      // Upsert each attack
      if (tornAttacks.length > 0) {
        const values = tornAttacks.map(flattenAttackToDrizzle);
        try {
          await db.insert(attacks).values(values).onConflictDoNothing();
          totalInserted += values.length;
        } catch {
          // Skip duplicates / errors
        }
      }

      // Pagination
      const nextUrl = getNextUrl(data);
      if (!nextUrl) break;

      // Append API key safely if missing
      let fullNextUrl = nextUrl;
      if (!fullNextUrl.includes('key=')) {
        try {
          const nextObj = new URL(fullNextUrl);
          nextObj.searchParams.set('key', apiKey);
          fullNextUrl = nextObj.toString();
        } catch {
          fullNextUrl += (fullNextUrl.includes('?') ? '&' : '?') + `key=${encodeURIComponent(apiKey)}`;
        }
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
