import type { APIRoute } from 'astro';
import { extractJwtFromCookie, authRequestId } from '../../../lib/auth';
import { verifyJwt } from '../../../lib/jwt';
import { sessionService } from '../../../lib/sessions';
import { recordSecurityEvent } from '../../../lib/security-events';
import { apiError, jsonResponse } from '../../../lib/permissions';
export const POST: APIRoute = async ({ request }) => {
  const requestId = authRequestId(request);
  try {
    const token = extractJwtFromCookie(request);
    const claims = token ? await verifyJwt(token) : null;
    if (claims) await sessionService.revoke(claims.sid, claims.jti, requestId);
    // Revocation makes the captured cookie inert. Do not emit Set-Cookie here:
    // this response may arrive after another tab's login has replaced the cookie.
    // The next login overwrites it; otherwise its existing expiry removes it.
    await recordSecurityEvent({ event: 'auth', action: 'logout', outcome: 'success', actorId: claims?.id, factionId: claims?.factionId, requestId, scope: { type: 'session' } });
    return jsonResponse({ success: true }, 200, requestId);
  } catch {
    await recordSecurityEvent({ event: 'auth', action: 'logout', outcome: 'failure', requestId, scope: { type: 'session' } });
    // Keep cookie on failure so the user can retry; never claim server revocation succeeded.
    return apiError('Sign-out could not be confirmed. Your server session may still be active. Retry sign-out.', 503, requestId);
  }
};
