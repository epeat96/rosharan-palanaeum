import { defineMiddleware } from 'astro:middleware';

export const onRequest = defineMiddleware(async (_context, next) => {
  const response = await next();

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
