import type { APIRoute } from 'astro';
import { signJwt, type AuthPayload } from '../../../lib/jwt';
import { fetchTornApiForRequest, registerTornKeyOwner } from '../../../lib/torn-api';
import { FAMILY_FACTION_IDS, reserveInbound, reserveLoginKey } from '../../../lib/upstream-policy';
import { readLoginJson, retryAfterHeader, upstreamFailure, upstreamJson, validTornKey } from '../../../lib/upstream-http';

export const POST: APIRoute = async (context) => {
  const { request, cookies } = context;
  try {
    const client = reserveInbound('login', request, () => context.clientAddress);
    const body = await readLoginJson(request);
    const apiKey = body && typeof body === 'object' && 'apiKey' in body ? body.apiKey : undefined;
    const trimmedKey = typeof apiKey === 'string' ? apiKey.trim() : undefined;
    if (!validTornKey(trimmedKey)) return upstreamJson({ error: 'Missing or invalid API key' }, 400);
    reserveLoginKey(trimmedKey, client);
    const res = await fetchTornApiForRequest(
      `https://api.torn.com/v2/user?selections=basic,faction&key=${encodeURIComponent(trimmedKey)}`,
      trimmedKey, request.signal
    );
    const data = await res.json().catch(() => null);
    // Rate exhaustion and transient HTTP failures must not be classified as invalid credentials.
    if (res.status === 429) return upstreamJson({ error: 'Torn API request budget exhausted' }, 429, retryAfterHeader(res));
    if (!res.ok) return upstreamJson({ error: 'Upstream Torn API error' }, 502);
    if (data?.error) {
      if ([5, 8, 9, 12, 15, 17].includes(data.error.code)) {
        return upstreamJson({ error: 'Torn API temporarily unavailable' }, data.error.code === 5 ? 429 : 502,
          data.error.code === 5 ? { 'Retry-After': '60' } : {});
      }
      return upstreamJson({ error: 'Invalid key', detail: data.error.error || 'Invalid key' }, 401);
    }
    if (!data) return upstreamJson({ error: 'Invalid response from Torn API' }, 502);
    const faction = data.faction;
    if (!faction || !FAMILY_FACTION_IDS.some(id => id === faction.id)) {
      return upstreamJson({ error: 'Wrong faction', wrongFactionName: faction?.name ?? 'No faction' }, 403);
    }
    const profile = data.profile;
    if (!profile || !Number.isSafeInteger(profile.id) || profile.id <= 0 || typeof profile.name !== 'string' || !profile.name) {
      return upstreamJson({ error: 'Invalid profile response from Torn' }, 502);
    }
    registerTornKeyOwner(trimmedKey, profile.id);
    const payload: AuthPayload = { id: profile.id, name: profile.name, factionId: faction.id,
      factionName: faction.name, position: faction.position };
    const token = await signJwt(payload);
    cookies.set('rosharan_jwt', token, {
      path: '/', httpOnly: true, secure: Boolean(import.meta.env?.PROD),
      maxAge: 30 * 24 * 60 * 60, sameSite: 'lax',
    });
    return upstreamJson({ success: true, ...payload });
  } catch (error) { return upstreamFailure(error); }
};
