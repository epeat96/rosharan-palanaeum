import type { APIRoute } from 'astro';
import { authRequestId, getRequestSession } from '../../../lib/auth';
import { devRoleCookie, getDevRoleState, isDevRole, isLocalDevelopment, isSameOriginMutation } from '../../../lib/dev-role';
import { apiError, jsonResponse, serverError } from '../../../lib/permissions';
import { readJsonBody, RequestBodyError } from '../../../lib/request-body';

const base = (import.meta.env?.BASE_URL ?? '/').replace(/\/$/, '');

/** Bounded native-form equivalent of the shared JSON reader. */
async function readForm(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new RequestBodyError(400);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  let completed = false;
  const deadline = performance.now() + 2000;
  try {
    if (request.signal.aborted) throw new RequestBodyError(499);
    const result = await Promise.race([
      (async () => {
        const buffer = new Uint8Array(1024);
        let size = 0;
        let yieldAt = performance.now() + 4;
        while (true) {
          if (performance.now() >= yieldAt) {
            await new Promise<void>(resolve => setTimeout(resolve, 0));
            yieldAt = performance.now() + 4;
          }
          if (request.signal.aborted) throw new RequestBodyError(499);
          if (performance.now() >= deadline) throw new RequestBodyError(408);
          const { done, value } = await reader.read();
          if (done) break;
          if (value.byteLength > buffer.length - size) throw new RequestBodyError(413);
          buffer.set(value, size); size += value.byteLength;
        }
        const params = new URLSearchParams(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size)));
        if ([...params.keys()].length !== 1 || params.getAll('role').length !== 1) throw new RequestBodyError(400);
        return { role: params.get('role') };
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new RequestBodyError(408)), 2000);
        onAbort = () => reject(new RequestBodyError(499));
        request.signal.addEventListener('abort', onAbort, { once: true });
      }),
    ]);
    completed = true;
    return result;
  } catch (error) {
    if (error instanceof RequestBodyError) throw error;
    throw new RequestBodyError(request.signal.aborted ? 499 : 400);
  } finally {
    clearTimeout(timer);
    if (onAbort) request.signal.removeEventListener('abort', onAbort);
    if (!completed) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export const GET: APIRoute = async ({ request }) => {
  const requestId = authRequestId(request);
  if (!isLocalDevelopment(request)) return apiError('Not found', 404, requestId);
  try {
    const session = await getRequestSession(request);
    if (!session) return apiError('Unauthorized', 401, requestId);
    return jsonResponse(getDevRoleState(request, session.actualAuth), 200, requestId);
  } catch { return serverError('Load development role', requestId); }
};

export const POST: APIRoute = async ({ request }) => {
  const requestId = authRequestId(request);
  if (!isLocalDevelopment(request)) return apiError('Not found', 404, requestId);
  if (!isSameOriginMutation(request)) return apiError('Forbidden', 403, requestId);
  try {
    if (!await getRequestSession(request, true)) return apiError('Unauthorized', 401, requestId);
    const contentType = request.headers.get('Content-Type')?.split(';')[0].trim();
    const form = contentType === 'application/x-www-form-urlencoded';
    if (!form && contentType !== 'application/json') return apiError('Unsupported content type', 415, requestId);
    const body = form ? await readForm(request) : await readJsonBody(request, { maxBytes: 1024, timeoutMs: 2000 });
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).length !== 1 || !('role' in body) || !isDevRole(body.role)) {
      return apiError('Choose a supported development role', 400, requestId);
    }
    const response = form ? new Response(null, { status: 303, headers: {
      Location: `${base}/dev/roles`, 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Request-Id': requestId,
    } }) : jsonResponse({ role: body.role }, 200, requestId);
    response.headers.set('Set-Cookie', devRoleCookie(body.role, request, base));
    return response;
  } catch (error) {
    if (error instanceof RequestBodyError) return apiError(error.message, error.status, requestId);
    return serverError('Save development role', requestId);
  }
};
