import { defineMiddleware } from 'astro:middleware';
import { authRequestId, getUserAuth } from './lib/auth';
import { recordSecurityEvent } from './lib/security-events';
import { apiError, isPublicRoute, jsonResponse, routePath, serverError } from './lib/permissions';
import { applyCsp } from './lib/csp-policy.mjs';
import { safeReturnTarget } from './lib/return-target';
import { isLocalDevelopment } from './lib/dev-role';

export const onRequest = defineMiddleware(async (context, next) => {
  const requestId = authRequestId(context.request);
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  // Reject lookalikes/outside-base paths before auth redirects or private route loading.
  const outsideBase = Boolean(base) && context.url.pathname !== base && !context.url.pathname.startsWith(`${base}/`);
  const path = routePath(context.url.pathname, base);
  const unavailableDevRoute = ['/dev/roles', '/api/dev/role'].includes(path) && !isLocalDevelopment(context.request);
  const publicRoute = !outsideBase && (path === '/api/csp-report' || isPublicRoute(path, import.meta.env.DEV));
  const privateResponse = !publicRoute || path === '/login' || path.startsWith('/api/auth/');
  let auth: Awaited<ReturnType<typeof getUserAuth>> = null;
  let response: Response;
  // Only middleware short-circuits are recorded here. Route-owned decisions retain
  // their existing recorder and no body, private path or requested target is read.
  async function accessStopped(outcome: 'denied' | 'failure') {
    await recordSecurityEvent({ event: 'auth', action: 'access', outcome, requestId, scope: { type: 'session' } });
    if (context.request.method === 'POST' && path === '/api/admin/users') {
      await recordSecurityEvent({ event: 'permission', action: 'guide_edit_change', outcome, requestId, scope: { type: 'family' } });
    } else if (context.request.method === 'POST' && path === '/api/war/clear') {
      await recordSecurityEvent({ event: 'purge', action: 'raw_data_purge', outcome, requestId, scope: { type: 'faction' } });
    }
  }
  try {
    if (outsideBase || unavailableDevRoute) {
      response = apiError('Not found', 404, requestId);
    } else {
      // Session resolution can fail when its repository is unavailable. Keep it
      // inside the same safe, correlated boundary as private route rendering.
      auth = publicRoute ? null : await getUserAuth(context.request);
      if (!publicRoute && !auth) {
        await accessStopped('denied');
        response = path.startsWith('/api/')
          ? apiError('Unauthorized', 401, requestId)
          : context.redirect(`${base}/login?returnTo=${encodeURIComponent(safeReturnTarget(context.url.pathname + context.url.search, base))}`, 302);
      } else {
        response = await next();
      }
    }
  } catch {
    if (!publicRoute && !auth && !outsideBase) await accessStopped('failure');
    const failure = serverError('Request', requestId);
    response = path.startsWith('/api/') ? failure : new Response('Unable to load page', {
      status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Request-Id': failure.headers.get('X-Request-Id')! },
    });
  }
  response = new Response(response.body, { status: response.status, statusText: response.statusText, headers: response.headers });
  if (privateResponse) {
    response.headers.set('Cache-Control', 'private, no-store');
    const vary = response.headers.get('Vary');
    response.headers.set('Vary', vary ? `${vary}, Cookie` : 'Cookie');
    if (path.startsWith('/api/') && response.status >= 400) {
      const status = response.status;
      const declaredRequestId = response.headers.get('X-Request-Id');
      const responseRequestId = declaredRequestId || requestId;
      const retryAfter = response.headers.get('Retry-After');
      const data = await response.json().catch(() => null);
      // Correlated handlers use the safe shared JSON helpers; unmarked 5xx errors stay redacted.
      const error = status >= 500 && !declaredRequestId ? 'Unable to complete request'
        : typeof data?.error === 'string' ? data.error : 'Request failed';
      if (status >= 500) serverError('API request', responseRequestId);
      const recovery: Record<string, unknown> = {};
      const importFailure = ['/api/war/fetch-attacks', '/api/war/fetch-revives'].includes(path)
        && declaredRequestId && data?.ok === false;
      if (importFailure) {
        recovery.ok = false;
        if (typeof data.partial === 'boolean') recovery.partial = data.partial;
        for (const field of ['pages', 'pagesFetched', 'inserted', 'duplicates', 'failedRows']) {
          if (Number.isSafeInteger(data[field]) && data[field] >= 0) recovery[field] = data[field];
        }
        for (const field of ['range', 'resume']) {
          const value = data[field];
          if (Number.isSafeInteger(value?.from) && value.from > 0 && Number.isSafeInteger(value?.to)
            && value.to > value.from && value.to - value.from <= 31 * 86400) {
            recovery[field] = { from: value.from, to: value.to };
          }
        }
        if (Number.isSafeInteger(data.source?.userId) && data.source.userId === auth?.id
          && data.source.factionId === auth?.factionId) {
          recovery.source = { userId: data.source.userId, factionId: data.source.factionId };
        }
      }
      // The report handler's exact-name conflict lookup is already faction scoped.
      // Retain only its bounded identity so the client can explicitly replace a
      // revision; never forward arbitrary nested error data.
      const existing = data?.existing;
      const reportConflict = auth && declaredRequestId && status === 409 && path === '/api/war/reports'
        && existing && typeof existing === 'object' && !Array.isArray(existing)
        && typeof existing.id === 'string'
        && /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(existing.id)
        && typeof existing.name === 'string' && existing.name.trim().length > 0 && existing.name.length <= 200
        && Number.isSafeInteger(existing.revision) && existing.revision > 0;
      response = jsonResponse({
        error, requestId: responseRequestId, ...recovery,
        ...(reportConflict ? { existing: { id: existing.id, name: existing.name, revision: existing.revision } } : {}),
        ...(path === '/api/auth/login' && status === 403 && typeof data?.wrongFactionName === 'string'
          ? { wrongFactionName: data.wrongFactionName } : {}),
      }, status, responseRequestId);
      if (retryAfter && /^\d+$/.test(retryAfter) && Number.isSafeInteger(Number(retryAfter))
        && Number(retryAfter) >= 1 && Number(retryAfter) <= 3600) {
        response.headers.set('Retry-After', retryAfter);
      }
    }
  }

  if (!response.headers.has('X-Request-Id') && (path.startsWith('/api/') || response.status >= 300)) response.headers.set('X-Request-Id', requestId);

  // Prevent MIME-type sniffing
  response.headers.set('X-Content-Type-Options', 'nosniff');

  // Block clickjacking
  response.headers.set('X-Frame-Options', 'SAMEORIGIN');

  // Limit referrer information leakage
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');

  // Disable browser features not needed by the app
  response.headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=()'
  );

  // Preserve Astro's per-page compiled-script/island hashes. Runtime observation
  // moves this same policy to report-only, with no competing enforced policy.
  applyCsp(response, { base, dev: import.meta.env.DEV });

  return response;
});
