import { defineMiddleware } from 'astro:middleware';
import { getUserAuth } from './lib/auth';
import { apiError, isPublicRoute, jsonResponse, routePath, serverError } from './lib/permissions';
import { randomUUID } from 'node:crypto';

export const onRequest = defineMiddleware(async (context, next) => {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  // Reject lookalikes/outside-base paths before auth redirects or private route loading.
  const outsideBase = Boolean(base) && context.url.pathname !== base && !context.url.pathname.startsWith(`${base}/`);
  const path = routePath(context.url.pathname, base);
  const publicRoute = !outsideBase && isPublicRoute(path, import.meta.env.DEV);
  const privateResponse = !publicRoute || path === '/login' || path.startsWith('/api/auth/');
  const auth = publicRoute || outsideBase ? null : await getUserAuth(context.request);
  let response: Response;
  if (outsideBase) {
    response = apiError('Not found', 404);
  } else if (!publicRoute && !auth) {
    response = path.startsWith('/api/')
      ? apiError('Unauthorized', 401)
      : context.redirect(`${base}/login`, 302);
  } else {
    try {
      response = await next();
    } catch {
      const failure = serverError('Request');
      response = path.startsWith('/api/') ? failure : new Response('Unable to load page', {
        status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Request-Id': failure.headers.get('X-Request-Id')! },
      });
    }
  }
  response = new Response(response.body, { status: response.status, statusText: response.statusText, headers: response.headers });
  if (privateResponse) {
    response.headers.set('Cache-Control', 'private, no-store');
    const vary = response.headers.get('Vary');
    response.headers.set('Vary', vary ? `${vary}, Cookie` : 'Cookie');
    if (path.startsWith('/api/') && response.status >= 400) {
      const status = response.status;
      const declaredRequestId = response.headers.get('X-Request-Id');
      const requestId = declaredRequestId || randomUUID();
      const retryAfter = response.headers.get('Retry-After');
      const data = await response.json().catch(() => null);
      // Correlated handlers use the safe shared JSON helpers; unmarked 5xx errors stay redacted.
      const error = status >= 500 && !declaredRequestId ? 'Unable to complete request'
        : typeof data?.error === 'string' ? data.error : 'Request failed';
      if (status >= 500) serverError('API request', requestId);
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
        error, requestId, ...recovery,
        ...(reportConflict ? { existing: { id: existing.id, name: existing.name, revision: existing.revision } } : {}),
        ...(path === '/api/auth/login' && status === 403 && typeof data?.wrongFactionName === 'string'
          ? { wrongFactionName: data.wrongFactionName } : {}),
      }, status, requestId);
      if (retryAfter && /^\d+$/.test(retryAfter) && Number.isSafeInteger(Number(retryAfter))
        && Number(retryAfter) >= 1 && Number(retryAfter) <= 3600) {
        response.headers.set('Retry-After', retryAfter);
      }
    }
  }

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

  // Content-Security-Policy
  // - default-src 'self': only same-origin by default
  // - script-src: 'unsafe-inline' needed for Astro island hydration scripts
  // - connect-src: allow Torn API calls from the browser (AuthGate verifies against Torn API)
  // - font-src: allow Google Fonts CDN used by the app
  // - style-src: same-origin + Google Fonts stylesheet + inline styles (Tailwind/theming)
  // - img-src: same-origin + data URIs (for inline SVGs)
  // - frame-ancestors: disallows being embedded in iframes (stronger than X-Frame-Options)
  response.headers.set(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data:",
      "connect-src 'self' https://api.torn.com",
      "frame-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ')
  );

  return response;
});
