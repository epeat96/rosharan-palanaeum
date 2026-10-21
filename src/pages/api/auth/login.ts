import type { APIRoute } from 'astro';
import { signJwt, verifyJwt, type AuthPayload } from '../../../lib/jwt';
import { extractJwtFromCookie, authRequestId } from '../../../lib/auth';
import { sessionService } from '../../../lib/sessions';
import { readJsonBody, RequestBodyError } from '../../../lib/request-body';
import { recordSecurityEvent } from '../../../lib/security-events';
import { isFamilyMember } from '../../../lib/permissions';
import { fetchTornApiForRequest, registerTornKeyOwner } from '../../../lib/torn-api';
import { FAMILY_FACTION_IDS, reserveInbound, reserveLoginKey } from '../../../lib/upstream-policy';
import { retryAfterHeader, upstreamFailure, upstreamJson, validTornKey } from '../../../lib/upstream-http';

const handleLogin: APIRoute = async (context) => {
  const { request, cookies } = context;
  try {
    const client = reserveInbound('login', request, () => context.clientAddress);
    const body = await readJsonBody(request, { maxBytes: 4096, timeoutMs: 5000 });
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
      return upstreamJson({ error: 'Invalid key or insufficient Torn permissions' }, 401);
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
    if (!isFamilyMember(payload)) return upstreamJson({ error: 'Invalid membership response from Torn' }, 502);
    const previousToken = extractJwtFromCookie(request);
    const previous = previousToken ? await verifyJwt(previousToken) : null;
    // Replacement revokes the former cookie session before a new credential is retained.
    if (previous) await sessionService.revoke(previous.sid, previous.jti, authRequestId(request));
    const session = await sessionService.create(payload, trimmedKey);
    const token = await signJwt({ ...payload, sid: session.id, jti: session.tokenId });
    cookies.set('rosharan_jwt', token, {
      path: '/', httpOnly: true, secure: Boolean(import.meta.env?.PROD),
      maxAge: 7 * 24 * 60 * 60, sameSite: 'lax',
    });
    return upstreamJson({ success: true, ...payload });
  } catch (error) {
    if (error instanceof RequestBodyError) return upstreamJson({ error: error.message }, error.status);
    return upstreamFailure(error);
  }
};

export const POST: APIRoute = async context => {
  const requestId = authRequestId(context.request);
  const response = await handleLogin(context);
  const data = await response.clone().json().catch(() => null);
  await recordSecurityEvent({ event: 'auth', action: 'login', outcome: response.ok ? 'success' : response.status < 500 ? 'denied' : 'failure',
    actorId: response.ok ? data?.id : undefined, factionId: response.ok ? data?.factionId : undefined, requestId, scope: { type: 'session' } });
  response.headers.set('X-Request-Id', requestId); return response;
};
