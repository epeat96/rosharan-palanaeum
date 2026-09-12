import type { APIRoute } from 'astro';
import { db } from '../../../lib/db';
import { revives } from '../../../lib/schema';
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
    let url = `https://api.torn.com/v2/faction/revives?${searchParams.toString()}`;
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

      const allRevives: TornRevive[] = data.revives ?? [];

      if (allRevives.length > 0) {
        const values = allRevives.map(flattenReviveToDrizzle);
        try {
          await db.insert(revives).values(values).onConflictDoNothing();
          totalInserted += values.length;
        } catch {
          // Skip errors
        }
      }

      // Pagination
      const nextUrl = getNextUrl(data);
      if (!nextUrl) break;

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

    return new Response(JSON.stringify({
      ok: true,
      pages: page,
      inserted: totalInserted,
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};
