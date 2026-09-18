import type { APIRoute } from 'astro';
import { db } from '../../../lib/db';
import { attacks, revives } from '../../../lib/schema';
import { and, gte, lte, eq, asc } from 'drizzle-orm';

import { buildWarMetrics, type RawAttack, type RawRevive } from '../../../lib/warMetrics';
import { fetchTornApi } from '../../../lib/torn-api';
import { getFactionId } from '../../../lib/auth';

export const GET: APIRoute = async ({ request }) => {
  try {
    const url = new URL(request.url);
    const from = parseInt(url.searchParams.get('from') || '0', 10);
    const to = parseInt(url.searchParams.get('to') || '2147483647', 10);
    const apiKey = request.headers.get('X-Torn-ApiKey');

    let ourFactionId = 0;
    const memberRoles = new Map<number, string>();
    const memberNames = new Map<number, string>();

    if (apiKey) {
      const resolvedFactionId = await getFactionId(request);
      if (resolvedFactionId) {
        ourFactionId = resolvedFactionId;
      }

      try {
        const rosterRes = await fetchTornApi(`https://api.torn.com/v2/faction/members?key=${encodeURIComponent(apiKey)}`);
        if (rosterRes.ok) {
          const data = await rosterRes.json();
          if (data?.members) {
            if (Array.isArray(data.members)) {
              for (const member of data.members) {
                memberRoles.set(member.id, member.position);
                memberNames.set(member.id, member.name);
              }
            } else {
              for (const [userIdStr, info] of Object.entries(data.members)) {
                memberRoles.set(Number(userIdStr), (info as any).position);
                memberNames.set(Number(userIdStr), (info as any).name);
              }
            }
          }
        }
      } catch (e) {
        console.error('Failed to fetch faction roster:', e);
      }
    }

    // Fetch all attacks within range
    const attacksResult = await db.select({
      id: attacks.id,
      started: attacks.started,
      attacker_id: attacks.attacker_id,
      attacker_name: attacks.attacker_name,
      attacker_faction_id: attacks.attacker_faction_id,
      defender_id: attacks.defender_id,
      defender_name: attacks.defender_name,
      defender_faction_id: attacks.defender_faction_id,
      defender_faction_name: attacks.defender_faction_name,
      mod_war: attacks.mod_war,
      chain: attacks.chain,
      result: attacks.result,
      respect_gain: attacks.respect_gain,
      mod_fair_fight: attacks.mod_fair_fight,
      mod_retaliation: attacks.mod_retaliation,
      mod_group: attacks.mod_group,
      mod_overseas: attacks.mod_overseas,
      mod_chain: attacks.mod_chain
    }).from(attacks)
      .where(and(gte(attacks.started, from), lte(attacks.started, to)))
      .orderBy(asc(attacks.started));

    if (!ourFactionId && attacksResult.length > 0) {
      const warAttack = attacksResult.find(a => a.mod_war === 2);
      if (warAttack && warAttack.attacker_faction_id) {
        ourFactionId = warAttack.attacker_faction_id;
      } else if (attacksResult[0].attacker_faction_id) {
        ourFactionId = attacksResult[0].attacker_faction_id;
      }
    }

    // Fetch all revives within range
    const revivesResult = await db.select({
      id: revives.id,
      timestamp: revives.timestamp,
      reviver_id: revives.reviver_id,
      reviver_name: revives.reviver_name,
      reviver_faction_id: revives.reviver_faction_id,
      reviver_skill: revives.reviver_skill,
      target_id: revives.target_id,
      target_name: revives.target_name,
      target_faction_id: revives.target_faction_id,
      target_faction_name: revives.target_faction_name,
      success_chance: revives.success_chance,
      result: revives.result
    }).from(revives)
      .where(and(gte(revives.timestamp, from), lte(revives.timestamp, to)))
      .orderBy(asc(revives.timestamp));

    const metricsResult = buildWarMetrics(
      attacksResult as RawAttack[],
      revivesResult as RawRevive[],
      ourFactionId,
      memberRoles,
      memberNames
    );

    return new Response(JSON.stringify(metricsResult), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};
