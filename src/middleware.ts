import { defineMiddleware } from 'astro:middleware';
import { getUserAuth } from './lib/auth';
import { apiError, isPublicRoute, jsonResponse, routePath, serverError } from './lib/permissions';
import { randomUUID } from 'node:crypto';

export const onRequest = defineMiddleware(async (context, next) => {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const path = routePath(context.url.pathname, base);
  const publicRoute = isPublicRoute(path, import.meta.env.DEV);
  const privateResponse = !publicRoute || path === '/login' || path.startsWith('/api/auth/');
  const auth = publicRoute ? null : await getUserAuth(context.request);
  let response: Response;
  if (!publicRoute && !auth) {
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
      if (response.status >= 500) {
        response = serverError('API request', response.headers.get('X-Request-Id') || undefined);
      } else {
        const requestId = response.headers.get('X-Request-Id') || randomUUID();
        const data = await response.json().catch(() => ({ error: 'Request failed' }));
        response = jsonResponse({
          error: typeof data?.error === 'string' ? data.error : 'Request failed', requestId,
          ...(path === '/api/auth/login' && response.status === 403 && typeof data?.wrongFactionName === 'string'
            ? { wrongFactionName: data.wrongFactionName } : {}),
        }, response.status, requestId);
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
