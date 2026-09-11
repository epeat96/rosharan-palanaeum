import type { APIRoute } from 'astro';
import { signJwt, type AuthPayload } from '../../../lib/jwt';
import { fetchTornApi } from '../../../lib/torn-api';

const ROSHARAN_FACTION_IDS = [55523, 53765, 56416];

export const POST: APIRoute = async ({ request, cookies }) => {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const apiKey = body?.apiKey;

    if (!apiKey || typeof apiKey !== 'string' || apiKey.trim() === '') {
      return new Response(JSON.stringify({ error: 'Missing API key' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const trimmedKey = apiKey.trim();

    let res: Response;
    try {
      res = await fetchTornApi(
        `https://api.torn.com/v2/user?selections=basic,faction&key=${encodeURIComponent(trimmedKey)}`
      );
    } catch {
      return new Response(JSON.stringify({ error: 'Could not reach Torn API' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const data = await res.json().catch(() => null);

    if (data?.error) {
      return new Response(
        JSON.stringify({
          error: 'Invalid key',
          detail: data.error.error || 'Invalid key',
        }),
        {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    if (!res.ok) {
      return new Response(JSON.stringify({ error: 'Upstream Torn API error' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const faction = data?.faction;
    if (!faction || !faction.id || !ROSHARAN_FACTION_IDS.includes(faction.id)) {
      return new Response(
        JSON.stringify({
          error: 'Wrong faction',
          wrongFactionName: faction?.name ?? 'No faction',
        }),
        {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    const profile = data?.profile;
    if (!profile || !profile.id || !profile.name) {
      return new Response(
        JSON.stringify({
          error: 'Invalid profile response from Torn',
        }),
        {
          status: 502,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    const payload: AuthPayload = {
      id: profile.id,
      name: profile.name,
      factionId: faction.id,
      factionName: faction.name,
      position: faction.position,
    };

    const token = await signJwt(payload);

    cookies.set('rosharan_jwt', token, {
      path: '/',
      httpOnly: true,
      secure: Boolean(import.meta.env?.PROD),
      maxAge: 30 * 24 * 60 * 60, // 30 days
      sameSite: 'lax',
    });

    return new Response(JSON.stringify({ success: true, ...payload }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'Server error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
