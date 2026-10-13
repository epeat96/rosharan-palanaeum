import { limitIdentity, RequestLimitError } from './request-limits';
import { UpstreamBudget } from './upstream-budget';

export class UpstreamError extends Error {
  constructor(message: string, public readonly status = 502) { super(message); }
}

export function validateTornRequest(url: string, apiKey?: string): { parsed: URL; key: string } {
    let parsed: URL;
    try { parsed = new URL(url); } catch { throw new UpstreamError('Invalid Torn URL', 400); }
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'api.torn.com' || parsed.port || parsed.username || parsed.password || parsed.hash) {
      throw new UpstreamError('Invalid Torn URL', 400);
    }
    const urlKey = parsed.searchParams.get('key');
    const key = apiKey || urlKey;
    if (!key || key.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(key) || (apiKey && urlKey && apiKey !== urlKey)) {
      throw new UpstreamError('Missing or invalid Torn API key', 400);
    }
    return { parsed, key };
}

export function createUpstreamFetcher(options: {
  fetch?: typeof fetch; now?: () => number; limit?: number; windowMs?: number;
  ownerLimit?: number; bootstrapLimit?: number; ownerTtlMs?: number;
  maxEntries?: number; timeoutMs?: number; maxResponseBytes?: number;
  maxConcurrent?: number; maxConcurrentPerKey?: number;
} = {}) {
  const budget = new UpstreamBudget(options);
  const active = new Map<string, number>();
  let inFlight = 0;
  const fetcher = async (url: string, apiKey?: string, signal?: AbortSignal): Promise<Response> => {
    const { parsed, key } = validateTornRequest(url, apiKey);
    // Explicit key is also attached to the request; neither raw keys nor URLs enter limiter state.
    parsed.searchParams.set('key', key);
    if (signal?.aborted) throw new UpstreamError('Request aborted', 499);
    const identity = limitIdentity(key);
    if (inFlight >= (options.maxConcurrent ?? 32) || (active.get(identity) ?? 0) >= (options.maxConcurrentPerKey ?? 8)) {
      throw new RequestLimitError(1);
    }
    budget.reserve(key);
    inFlight++;
    active.set(identity, (active.get(identity) ?? 0) + 1);
    const controller = new AbortController();
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let rejectDeadline!: (reason: unknown) => void;
    const deadline = new Promise<never>((_resolve, reject) => { rejectDeadline = reject; });
    const stop = (error: UpstreamError) => {
      rejectDeadline(error);
      controller.abort(error);
      // Cancellation must not itself become an unbounded wait.
      void reader?.cancel().catch(() => {});
    };
    const abort = () => stop(new UpstreamError('Request aborted', 499));
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => stop(new UpstreamError('Torn API timed out', 504)), options.timeoutMs ?? 10_000);
    try {
      const operation = async () => {
        // Deliberately no automatic retries: every caller retry spends another reservation.
        // Redirects may leak credentials or bypass the upstream host constraint.
        const response = await (options.fetch ?? globalThis.fetch)(parsed.toString(), { signal: controller.signal, redirect: 'error' });
        if (controller.signal.aborted) {
          void response.body?.cancel().catch(() => {});
          throw controller.signal.reason;
        }
        if (response.status === 429) budget.noteResponse(key, response.status, undefined, response.headers.get('Retry-After'));
        const maxBytes = options.maxResponseBytes ?? 4 * 1024 * 1024;
        const declared = Number(response.headers.get('content-length'));
        if (declared > maxBytes) {
          void response.body?.cancel().catch(() => {});
          throw new UpstreamError('Torn response too large');
        }
        const chunks: Uint8Array[] = [];
        let size = 0;
        if (response.body) {
          reader = response.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > maxBytes) {
              void reader.cancel().catch(() => {});
              throw new UpstreamError('Torn response too large');
            }
            chunks.push(value);
          }
        }
        const body = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
        let errorCode: number | undefined;
        try {
          const data = JSON.parse(new TextDecoder().decode(body));
          if (typeof data?.error?.code === 'number') errorCode = data.error.code;
        } catch { /* Routes classify malformed JSON; HTTP throttles still establish backoff. */ }
        budget.noteResponse(key, response.status, errorCode, response.headers.get('Retry-After'));
        return new Response([204, 205, 304].includes(response.status) ? null : body, {
          status: response.status, statusText: response.statusText, headers: response.headers,
        });
      };
      return await Promise.race([operation(), deadline]);
    } catch (error) {
      if (error instanceof UpstreamError) throw error;
      if (controller.signal.aborted) throw controller.signal.reason;
      throw new UpstreamError('Could not reach Torn API');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      inFlight--;
      const remaining = (active.get(identity) ?? 1) - 1;
      if (remaining) active.set(identity, remaining); else active.delete(identity);
    }
  };
  return Object.assign(fetcher, {
    registerKeyOwner: (apiKey: string, userId: number) => budget.registerKeyOwner(apiKey, userId),
    forgetKeyOwner: (apiKey: string) => budget.forgetKeyOwner(apiKey),
    isKeyOwnerKnown: (apiKey: string) => budget.isKeyOwnerKnown(apiKey),
  });
}
