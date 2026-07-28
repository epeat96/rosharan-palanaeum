import type { APIRoute } from 'astro';
import { getPool, initSchema } from '../../../lib/db';
import {
  getNextUrl,
  isExhausted,
  getFromParam,
  sleep,
  REQUEST_DELAY,
} from '../../../lib/torn-pagination';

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

const UPSERT_SQL = `
INSERT INTO revives (
  id, timestamp,
  reviver_id, reviver_name, reviver_faction_id, reviver_faction_name, reviver_skill,
  target_id, target_name, target_faction_id, target_faction_name,
  target_hospital_reason, target_early_discharge, target_last_action, target_online_status,
  success_chance, result
) VALUES (
  $1, $2,
  $3, $4, $5, $6, $7,
  $8, $9, $10, $11,
  $12, $13, $14, $15,
  $16, $17
)
ON CONFLICT (id) DO NOTHING;
`;

function flattenRevive(r: TornRevive): unknown[] {
  const reviver = r.reviver ?? {};
  const revFac = reviver.faction ?? {};
  const target = r.target ?? {};
  const tgtFac = target.faction ?? {};

  return [
    r.id,
    r.timestamp ?? null,
    reviver.id ?? null,
    reviver.name ?? null,
    revFac.id ?? null,
    revFac.name ?? null,
    reviver.skill ?? null,
    target.id ?? null,
    target.name ?? null,
    tgtFac.id ?? null,
    tgtFac.name ?? null,
    target.hospital_reason ?? null,
    target.early_discharge ?? false,
    target.last_action ?? null,
    target.online_status ?? null,
    r.success_chance ?? null,
    r.result ?? null,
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

    // Determine enemy faction from first ranked-war attack
    const warRow = await pool.query(
      'SELECT defender_faction_id FROM attacks WHERE mod_war = 2 ORDER BY started ASC LIMIT 1'
    );
    const warFactionId = warRow.rows[0]?.defender_faction_id;

    if (!warFactionId) {
      return new Response(JSON.stringify({
        error: 'Could not determine enemy faction. Fetch attacks first and ensure there is at least one ranked-war hit.'
      }), { status: 400 });
    }

    let url = `https://api.torn.com/v2/faction/revives?limit=100&sort=ASC&from=${from}&to=${to}&key=${apiKey}`;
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

      const allRevives: TornRevive[] = data.revives ?? [];

      // Filter: only revives where the target belongs to the war faction
      const warRevives = allRevives.filter(
        r => (r.target?.faction?.id) === warFactionId
      );

      for (const revive of warRevives) {
        try {
          await pool.query(UPSERT_SQL, flattenRevive(revive));
          totalInserted++;
        } catch {
          // Skip errors on individual rows
        }
      }

      // Pagination
      const nextUrl = getNextUrl(data);
      if (!nextUrl) break;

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

    return new Response(JSON.stringify({
      ok: true,
      pages: page,
      inserted: totalInserted,
      warFactionId,
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};
