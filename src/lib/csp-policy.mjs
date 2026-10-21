// Astro generates hashes only for its trusted compiled scripts and island runtime.
// SSR emits them in the response header; never derive script trust from response HTML.
export const cspConfiguration = {
  algorithm: /** @type {const} */ ('SHA-256'),
  scriptDirective: { resources: ["'self'", { resource: "'none'", kind: /** @type {const} */ ('attribute') }] },
  // React charts, theme and Tailwind use style attributes. Script policy remains strict.
  styleDirective: { resources: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'] },
};

const restrictions = [
  "default-src 'self'", "object-src 'none'", "frame-src 'none'", "frame-ancestors 'none'",
  "base-uri 'none'", "form-action 'self'", "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data:",
];

/** @param {Response} response @param {{base: string, dev: boolean, mode?: string}} options */
export function applyCsp(response, { base, dev, mode = process.env.CSP_MODE }) {
  const directives = new Map();
  const generated = response.headers.get('Content-Security-Policy');
  for (const entry of (generated || '').split(';')) {
    const directive = entry.trim();
    if (directive) directives.set(directive.split(/\s/, 1)[0], directive);
  }
  // API/error/redirect responses have no Astro-generated policy; fail closed for scripts.
  if (!directives.has('script-src')) directives.set('script-src', `script-src 'self'${dev ? " 'unsafe-inline'" : ''}`);
  if (!directives.has('style-src')) directives.set('style-src', "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com");
  if (!dev) directives.set('script-src-attr', "script-src-attr 'none'");
  for (const directive of restrictions) directives.set(directive.split(' ', 1)[0], directive);
  directives.set('connect-src', `connect-src 'self'${dev ? ' ws: wss:' : ''}`);
  directives.set('report-uri', `report-uri ${base.replace(/\/+$/, '')}/api/csp-report`);
  response.headers.delete('Content-Security-Policy');
  response.headers.delete('Content-Security-Policy-Report-Only');
  response.headers.set(!dev && mode === 'report-only' ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy', [...directives.values()].join('; '));
}
