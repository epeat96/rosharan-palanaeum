/** A return destination is a local application path, never a URL or a fetch endpoint. */
export function safeReturnTarget(value: string | null, base: string): string {
  const prefix = base.replace(/\/+$/, '');
  const fallback = `${prefix}/`;
  if (!value || value.length > 2048 || !value.startsWith('/') || value.includes('#') || /[\x00-\x20\x7f]/.test(value)) return fallback;
  let decoded = value;
  // Reject nested encodings too: browsers/proxies must not reinterpret a safe-looking path.
  for (let i = 0; i < 4; i++) {
    if (/[\\\x00-\x1f\x7f]/.test(decoded) || decoded.includes('//')) return fallback;
    const path = decoded.split('?')[0];
    if (path.split('/').some(segment => segment === '.' || segment === '..')) return fallback;
    try { const next = decodeURIComponent(decoded); if (next === decoded) break; decoded = next; }
    catch { return fallback; }
    if (i === 3) return fallback;
  }
  const path = decoded.split('?')[0];
  if (prefix && path !== prefix && !path.startsWith(`${prefix}/`)) return fallback;
  const route = path.slice(prefix.length).replace(/\/+$/, '') || '/';
  if (route === '/login' || route === '/api' || route.startsWith('/api/')) return fallback;
  return value;
}
