/** Server-known presentation hints only; never participate in readiness. */
export interface PageSkeletonShape {
  title?: string;
  library?: { featured: number; regular: number; empty: boolean; filtered: boolean; hasGuides: boolean };
}

export type PageLoadingKind = 'login' | 'library' | 'reading' | 'editor' | 'dashboard' | 'war' | 'accolades' | 'roster' | 'admin' | 'dev' | 'other';

/** Explicit finite participants; unknown/later work can never extend the gate. */
export function createPageReadiness(expected: readonly string[]) {
  const pending = new Set(expected);
  return {
    settle(key: string) { pending.delete(key); },
    getSnapshot: () => ({ ready: pending.size === 0, pending: [...pending] }),
  };
}

export function pageLoadingRoute(pathname: string, base = '/'): { kind: PageLoadingKind; expected: string[] } {
  const prefix = base.replace(/\/$/, '');
  if (prefix && pathname !== prefix && !pathname.startsWith(`${prefix}/`)) return { kind: 'other', expected: [] };
  const path = (pathname.slice(prefix.length) || '/').replace(/\/$/, '') || '/';
  if (path === '/login') return { kind: 'login', expected: ['login', 'assets'] };
  const shared = ['session', 'assets'];
  if (path === '/') return { kind: 'library', expected: [...shared, 'guide-controls'] };
  if (path === '/guides/new' || /^\/guides\/[^/]+\/edit$/.test(path)) return { kind: 'editor', expected: [...shared, 'editor'] };
  if (/^\/guides\/[^/]+$/.test(path)) return { kind: 'reading', expected: shared };
  if (path === '/tools/dashboard') return { kind: 'dashboard', expected: [...shared, 'dashboard'] };
  if (path === '/war') return { kind: 'war', expected: [...shared, 'war-permissions', 'war-source', 'war-history', 'war-imports'] };
  if (path === '/war/accolades') return { kind: 'accolades', expected: shared };
  if (path === '/roster') return { kind: 'roster', expected: [...shared, 'roster'] };
  if (path === '/admin') return { kind: 'admin', expected: [...shared, 'roster', 'permissions'] };
  if (path.startsWith('/dev/')) return { kind: 'dev', expected: shared };
  return { kind: 'other', expected: shared };
}

const eventName = 'archive:page-ready';
// Store on this document, so a late island and the shell script can initialize in
// either order. Full navigation cannot carry an old document's readiness forward.
type ReadyDocument = Document & { archiveReadyKeys?: Set<string> };
export function settledPageKeys(doc: Document): ReadonlySet<string> {
  return (doc as ReadyDocument).archiveReadyKeys ??= new Set();
}
export function markPageReady(key: string, doc?: Document) {
  if (!doc) {
    if (typeof document === 'undefined') return;
    doc = document;
  }
  const keys = settledPageKeys(doc) as Set<string>;
  if (keys.has(key)) return;
  keys.add(key);
  doc.dispatchEvent(new CustomEvent(eventName, { detail: key }));
}
export { eventName as pageReadyEvent };
