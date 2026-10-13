import { RequestLimitError } from './request-limits';
import { UpstreamError } from './upstream-fetch';
import { UpstreamPolicyError } from './upstream-policy';

export function upstreamJson(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
}
export function upstreamFailure(error: unknown): Response {
  if (error instanceof RequestLimitError) return upstreamJson({ error: error.message }, 429, { 'Retry-After': String(error.retryAfter) });
  if (error instanceof UpstreamError || error instanceof UpstreamPolicyError) return upstreamJson({ error: error.message }, error.status);
  return upstreamJson({ error: 'Server error' }, 500);
}
export function validTornKey(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(value);
}
export function retryAfterHeader(response: Response): Record<string, string> {
  if (response.status !== 429) return {};
  const value = response.headers.get('Retry-After');
  const seconds = value && /^\d+$/.test(value) ? Number(value) : 60;
  return { 'Retry-After': String(Math.min(3600, Math.max(1, seconds))) };
}

/** Bound bytes and time even when Content-Length is absent, false, or chunked. */
export async function readLoginJson(request: Request, maxBytes = 4096, timeoutMs = 5000): Promise<unknown> {
  const length = request.headers.get('Content-Length');
  if (length && Number(length) > maxBytes) {
    void request.body?.cancel().catch(() => {});
    throw new UpstreamPolicyError('Request body too large', 413);
  }
  if (!request.body) throw new UpstreamPolicyError('Invalid JSON body', 400);
  const reader = request.body.getReader();
  let rejectDeadline!: (reason: unknown) => void;
  const deadline = new Promise<never>((_resolve, reject) => { rejectDeadline = reject; });
  const stop = (error: UpstreamPolicyError) => { rejectDeadline(error); void reader.cancel().catch(() => {}); };
  const abort = () => stop(new UpstreamPolicyError('Request aborted', 499));
  const timer = setTimeout(() => stop(new UpstreamPolicyError('Request body timed out', 408)), timeoutMs);
  request.signal.addEventListener('abort', abort, { once: true });
  if (request.signal.aborted) abort();
  try {
    const operation = async () => {
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) throw new UpstreamPolicyError('Request body too large', 413);
        chunks.push(value);
      }
      const body = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
      try { return JSON.parse(new TextDecoder().decode(body)); }
      catch { throw new UpstreamPolicyError('Invalid JSON body', 400); }
    };
    return await Promise.race([operation(), deadline]);
  } catch (error) {
    void reader.cancel().catch(() => {});
    if (error instanceof UpstreamPolicyError) throw error;
    throw new UpstreamPolicyError('Invalid JSON body', 400);
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener('abort', abort);
  }
}
