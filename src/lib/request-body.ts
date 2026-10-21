export type RequestBodyStatus = 400 | 408 | 413 | 499;
const messages: Record<RequestBodyStatus, string> = {
  400: 'Invalid JSON request body.',
  408: 'Request body timed out. Please retry.',
  413: 'Request body exceeds the allowed size.',
  499: 'Request was cancelled.',
};

/** Safe for a JSON error response: never includes parser, stream or abort details. */
export class RequestBodyError extends Error {
  constructor(public readonly status: RequestBodyStatus) {
    super(messages[status]);
    this.name = 'RequestBodyError';
  }
}

/** Call after authorization. Bounds actual streamed bytes even without an honest Content-Length. */
export async function readJsonBody(request: Request, options: { maxBytes: number; timeoutMs?: number }): Promise<unknown> {
  const { maxBytes, timeoutMs = 10_000 } = options;
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0
    || !Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2_147_483_647) {
    throw new RangeError('Body limits must be positive safe integers within the timer range.');
  }
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  let complete = false;
  const deadline = performance.now() + timeoutMs;
  try {
    reader = request.body?.getReader();
    if (request.signal.aborted) throw new RequestBodyError(499);
    const length = request.headers.get('Content-Length');
    if (length !== null && /^\d+$/.test(length) && Number(length) > maxBytes) throw new RequestBodyError(413);
    if (!reader) throw new RequestBodyError(400);
    const interrupted = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new RequestBodyError(408)), timeoutMs);
      onAbort = () => reject(new RequestBodyError(499));
      request.signal.addEventListener('abort', onAbort, { once: true });
    });
    // Race once for the entire operation; racing each tiny chunk would accumulate
    // pending reactions on the deadline promise until the body finished.
    const consume = async () => {
      const buffer = new Uint8Array(maxBytes);
      let used = 0;
      let yieldAt = performance.now() + 4;
      while (true) {
        // Ready/empty chunks can otherwise monopolize the microtask queue and
        // prevent network abort events or timer callbacks from ever running.
        if (performance.now() >= yieldAt) {
          await new Promise<void>(resolve => setTimeout(resolve, 0));
          yieldAt = performance.now() + 4;
        }
        if (request.signal.aborted) throw new RequestBodyError(499);
        if (performance.now() >= deadline) throw new RequestBodyError(408);
        const { done, value } = await reader!.read();
        if (request.signal.aborted) throw new RequestBodyError(499);
        if (performance.now() >= deadline) throw new RequestBodyError(408);
        if (done) break;
        if (!(value instanceof Uint8Array)) throw new RequestBodyError(400);
        if (value.byteLength > maxBytes - used) throw new RequestBodyError(413);
        buffer.set(value, used);
        used += value.byteLength;
      }
      const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, used));
      const result: unknown = JSON.parse(text);
      if (performance.now() >= deadline) throw new RequestBodyError(408);
      return result;
    };
    const result = await Promise.race([consume(), interrupted]);
    complete = true;
    return result;
  } catch (error) {
    if (error instanceof RequestBodyError) throw error;
    throw new RequestBodyError(request.signal.aborted ? 499 : 400);
  } finally {
    clearTimeout(timer);
    if (onAbort) request.signal.removeEventListener('abort', onAbort);
    // Cancellation is best-effort and must never extend the deadline.
    if (reader) {
      if (!complete) void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }
}
