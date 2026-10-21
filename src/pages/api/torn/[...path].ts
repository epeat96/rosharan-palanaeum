import type { APIRoute } from 'astro';
import { getUserAuth, getRequestTornKey } from '../../../lib/auth';
import { fetchTornApiForRequest } from '../../../lib/torn-api';
import { FAMILY_FACTION_IDS, reserveInbound, reserveProxySession } from '../../../lib/upstream-policy';
import { retryAfterHeader, upstreamFailure, upstreamJson, validTornKey } from '../../../lib/upstream-http';

const ALLOWED_ROSTER_PATHS = new Set(FAMILY_FACTION_IDS.map(id => `faction/${id}/members`));

/** AuthGate logs in through /api/auth/login. This endpoint only serves family roster reads. */
export const GET: APIRoute = async (context) => {
  const { params, request } = context;
  try {
    reserveInbound('proxy', request, () => context.clientAddress);
    const path = params.path;
    // Current consumers send no options. Reject rather than forwarding unknown/duplicate parameters.
    if (!path || !ALLOWED_ROSTER_PATHS.has(path) || new URL(request.url).search) return upstreamJson({ error: 'Unsupported Torn proxy operation or query options' }, 400);
    const auth = await getUserAuth(request);
    if (!auth) return upstreamJson({ error: 'Authentication required' }, 401);
    if (!Number.isSafeInteger(auth.id) || auth.id <= 0 || !FAMILY_FACTION_IDS.some(id => id === auth.factionId)) {
      return upstreamJson({ error: 'Family faction membership required' }, 403);
    }
    reserveProxySession(auth.id);
    const apiKey = await getRequestTornKey(request);
    if (!validTornKey(apiKey)) return upstreamJson({ error: 'Session credential unavailable. Sign in again.' }, 401);
    const tornUrl = `https://api.torn.com/v2/${path}?key=${encodeURIComponent(apiKey)}`;
    const response = await fetchTornApiForRequest(tornUrl, apiKey, request.signal);
    let data: unknown;
    try { data = await response.json(); }
    catch { return upstreamJson({ error: 'Invalid response from Torn API' }, 502); }
    if (response.ok && data && typeof data === 'object' && 'error' in data &&
        data.error && typeof data.error === 'object' && 'code' in data.error && data.error.code === 5) {
      return upstreamJson(data, 429, { 'Retry-After': '60' });
    }
    return upstreamJson(data, response.status, retryAfterHeader(response));
  } catch (error) { return upstreamFailure(error); }
};
