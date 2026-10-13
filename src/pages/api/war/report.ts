import type { APIRoute } from 'astro';
import { db } from '../../../lib/db';
import { attacks, revives } from '../../../lib/schema';
import { asc } from 'drizzle-orm';

import { buildWarMetrics, type RawAttack, type RawRevive } from '../../../lib/warMetrics';
import { fetchTornApi } from '../../../lib/torn-api';
import { ImportError, verifyImportCredential, retryAfterSeconds } from '../../../lib/import-credential';
import { RequestLimitError } from '../../../lib/request-limits';
import { UpstreamError } from '../../../lib/upstream-fetch';
import { getUserAuth } from '../../../lib/auth';
import { apiError, jsonResponse, parseReportRange, scopedAttacks, scopedRevives, serverError } from '../../../lib/permissions';

export const GET: APIRoute = async ({ request }) => {
  try {
    const auth = await getUserAuth(request);
    if (!auth) return apiError('Unauthorized', 401);
    const ourFactionId = auth.factionId;
    const url = new URL(request.url);
    const range = parseReportRange(url.searchParams.get('from'), url.searchParams.get('to'));
    if (!range) return apiError('Invalid report time range', 400);
    const { from, to } = range;
    const apiKey = request.headers.get('X-Torn-ApiKey');

    const memberRoles = new Map<number, string>();
    const memberNames = new Map<number, string>();

    if (apiKey) {
      try {
        await verifyImportCredential(apiKey, auth);
        const rosterRes = await fetchTornApi(`https://api.torn.com/v2/faction/${ourFactionId}/members?key=${encodeURIComponent(apiKey)}`, apiKey);
        if (rosterRes.status === 429) throw new RequestLimitError(retryAfterSeconds(rosterRes));
        if (!rosterRes.ok) throw new UpstreamError('Could not load faction roster');
        if (rosterRes.ok) {
          const data = await rosterRes.json();
          if (data?.error?.code === 5) throw new RequestLimitError(retryAfterSeconds(rosterRes));
          if (data?.error) throw new UpstreamError('Could not load faction roster');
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
      } catch (error) {
        if (error instanceof ImportError || error instanceof UpstreamError || error instanceof RequestLimitError) {
          const response = apiError(error.message, error.status);
          if (error instanceof RequestLimitError) response.headers.set('Retry-After', String(error.retryAfter));
          return response;
        }
        return apiError('Could not load faction roster', 502);
      }
    }

    // Read only attacks involving the verified faction within the requested range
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
      .where(scopedAttacks(ourFactionId, from, to))
      .orderBy(asc(attacks.started));

    // Read only revives performed by the verified faction within the requested range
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
      .where(scopedRevives(ourFactionId, from, to))
      .orderBy(asc(revives.timestamp));

    const metricsResult = buildWarMetrics(
      attacksResult as RawAttack[],
      revivesResult as RawRevive[],
      ourFactionId,
      memberRoles,
      memberNames
    );

    return jsonResponse(metricsResult);
  } catch {
    return serverError('Load live report');
  }
};
