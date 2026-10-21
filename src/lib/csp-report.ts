import { readJsonBody, RequestBodyError } from './request-body';

const directives = new Set(['default-src', 'script-src', 'script-src-elem', 'script-src-attr',
  'style-src', 'style-src-elem', 'style-src-attr', 'connect-src', 'font-src', 'img-src',
  'object-src', 'frame-src', 'frame-ancestors', 'base-uri', 'form-action', 'worker-src', 'media-src', 'manifest-src']);
type ReportEvent = { event: 'csp_violation'; directive: string; blocked: string; disposition: string };

function redact(value: unknown): ReportEvent | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const directive = body['effective-directive'] ?? body.effectiveDirective;
  const disposition = body.disposition;
  if (typeof directive !== 'string' || !directives.has(directive)
    || (disposition !== 'enforce' && disposition !== 'report')) return null;
  const blocked = body['blocked-uri'] ?? body.blockedURL;
  // Even a pathname or hostname can contain a credential. Retain only fixed categories.
  const category = blocked === 'inline' || blocked === 'eval' ? blocked
    : typeof blocked === 'string' && /^https?:\/\//i.test(blocked) ? 'external'
    : typeof blocked === 'string' && blocked.startsWith('data:') ? 'data'
    : typeof blocked === 'string' && blocked.startsWith('blob:') ? 'blob' : 'other';
  return { event: 'csp_violation', directive, blocked: category, disposition };
}

export function createCspReportHandler({ log = (event: ReportEvent) => console.info(JSON.stringify(event)),
  timeoutMs = 1000, maxReportsPerMinute = 120,
}: { log?: (event: ReportEvent) => void; timeoutMs?: number; maxReportsPerMinute?: number } = {}) {
  // Global bounded single-instance budget: no attacker-controlled IP/URL keys or growing maps.
  let windowStart = Date.now();
  let requests = 0;
  const response = (status: number) => new Response(null, { status,
    headers: { 'Cache-Control': 'no-store', ...(status === 429 ? { 'Retry-After': '60' } : {}) } });
  return async (request: Request): Promise<Response> => {
    const now = Date.now();
    if (now - windowStart >= 60_000) { windowStart = now; requests = 0; }
    if (++requests > maxReportsPerMinute) return response(429);
    const type = request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase();
    if (!['application/csp-report', 'application/reports+json', 'application/json'].includes(type || '')) return response(415);
    let payload: unknown;
    try { payload = await readJsonBody(request, { maxBytes: 16_384, timeoutMs }); }
    catch (error) { return response(error instanceof RequestBodyError ? error.status : 400); }
    const entries = Array.isArray(payload)
      ? payload.length > 0 && payload.length <= 10 ? payload.map(entry => entry?.type === 'csp-violation' ? entry.body : null) : []
      : payload && typeof payload === 'object' ? [(payload as Record<string, unknown>)['csp-report']] : [];
    const events = entries.map(redact);
    if (!events.length || events.some(event => !event)) return response(400);
    for (const event of events) {
      // Observational telemetry must not turn a browser report into an application failure.
      try { log(event!); } catch { /* No raw body or exception logging. */ }
    }
    return response(204);
  };
}
