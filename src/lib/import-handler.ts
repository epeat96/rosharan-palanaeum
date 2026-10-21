import { readJsonBody, RequestBodyError } from './request-body';
import { getUserAuth } from './auth';
import { fetchTornApi } from './torn-api';
import { getNextUrl, getFromParam, validatePaginationUrl, sleep, REQUEST_DELAY, type ImportEndpoint } from './torn-pagination';
import { RequestLimitError } from './request-limits';
import { UpstreamError } from './upstream-fetch';
import { jsonResponse } from './permissions';
import { ImportError, verifyImportCredential, retryAfterSeconds, type ImportAuth, type ImportFetcher } from './import-credential';

const ALLOWED_FACTION_IDS = [55523, 53765, 56416];
export const IMPORT_MAX_PAGES = 200;
export const IMPORT_MAX_DURATION_MS = 120_000;
export const IMPORT_MAX_RANGE_SECONDS = 31 * 86400;

interface ImportOptions<T extends { id: number }, Row> {
  endpoint: ImportEndpoint;
  mapRow: (item: T) => Row;
  insertBatch: (rows: Row[], remainingTime: () => number) => Promise<{ id: number }[]>;
  getAuth?: (request: Request) => Promise<ImportAuth | null>;
  fetchApi?: ImportFetcher;
  delay?: (ms: number) => Promise<void>;
  now?: () => number;
  maxPages?: number;
  maxDurationMs?: number;
}

function json(body: unknown, status: number, retryAfter?: number): Response {
  const response = jsonResponse(body, status);
  if (retryAfter !== undefined) response.headers.set('Retry-After', String(retryAfter));
  return response;
}

/** Count only returned persisted IDs; incomplete pages are safe to replay using the same range. */
export function createImportHandler<T extends { id: number }, Row>(options: ImportOptions<T, Row>) {
  const { endpoint, mapRow, insertBatch } = options;
  const getAuth = options.getAuth ?? getUserAuth;
  const fetchApi = options.fetchApi ?? fetchTornApi;
  const delay = options.delay ?? sleep;
  const now = options.now ?? Date.now;
  const maxPages = options.maxPages ?? IMPORT_MAX_PAGES;
  const maxDurationMs = options.maxDurationMs ?? IMPORT_MAX_DURATION_MS;

  return async (request: Request): Promise<Response> => {
    const apiKey = request.headers.get('X-Torn-ApiKey')?.trim();
    if (!apiKey) return json({ ok: false, error: 'Missing or invalid X-Torn-ApiKey header' }, 401);
    const auth = await getAuth(request);
    if (!auth || !ALLOWED_FACTION_IDS.includes(auth.factionId)) {
      return json({ ok: false, error: 'Unauthorized: not a member of an allowed faction' }, 403);
    }
    let from: number, to: number;
    try {
      const body = await readJsonBody(request, { maxBytes: 16384, timeoutMs: 5000 }) as { from: number; to: number };
      from = body.from; to = body.to;
      if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from <= 0 || to <= from || to - from > IMPORT_MAX_RANGE_SECONDS) throw new Error();
    } catch (error) {
      if (error instanceof RequestBodyError) return json({ ok: false, error: error.message }, error.status);
      return json({ ok: false, error: 'Invalid body. Expected positive safe integer { from, to } with from < to and a range of at most 31 days' }, 400);
    }

    const range = { from, to };
    let pages = 0, pagesFetched = 0, inserted = 0, duplicates = 0, failedRows = 0;
    let resumeFrom = from;
    let source: { userId: number; factionId: number } | undefined;
    const deadline = now() + maxDurationMs;
    const remainingTime = () => {
      const remaining = deadline - now();
      if (remaining <= 0) throw new ImportError('Import time budget exceeded; retry the incomplete range');
      return remaining;
    };
    // Bounds even an upstream call that hangs. A late response never reaches the write loop.
    const boundedUpstream = async <Value>(work: () => Promise<Value>): Promise<Value> => {
      const remaining = remainingTime();
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          work(),
          new Promise<never>((_, reject) => {
            timeout = setTimeout(() => reject(new ImportError('Import time budget exceeded; retry the incomplete range')), remaining);
          }),
        ]);
      } finally { clearTimeout(timeout); }
    };
    const boundedFetch: ImportFetcher = (url, key) => boundedUpstream(() => fetchApi(url, key));
    const readJson = (response: Response) => boundedUpstream(() => response.json());

    try {
      source = await verifyImportCredential(apiKey, auth, boundedFetch, readJson);
      let url = validatePaginationUrl(`?from=${from}`, endpoint, range);
      const visited = new Set<number>();
      while (url) {
        remainingTime();
        if (pagesFetched >= maxPages) throw new ImportError('Import page budget exceeded; retry the incomplete range');
        const cursor = getFromParam(url)!;
        if (visited.has(cursor)) throw new ImportError('Torn pagination cursor cycle detected');
        visited.add(cursor);
        resumeFrom = cursor;
        const requestUrl = new URL(url);
        requestUrl.searchParams.set('key', apiKey);
        let response: Response;
        try { response = await boundedFetch(requestUrl.toString(), apiKey); }
        catch (error) {
          if (error instanceof ImportError || error instanceof RequestLimitError || error instanceof UpstreamError) throw error;
          throw new ImportError('Could not reach Torn API');
        }
        if (response.status === 429) throw new RequestLimitError(retryAfterSeconds(response));
        if (!response.ok) throw new ImportError(`Torn API returned ${response.status}`);
        let data: any;
        try { data = await readJson(response); }
        catch (error) {
          if (error instanceof ImportError || error instanceof RequestLimitError || error instanceof UpstreamError) throw error;
          throw new ImportError('Torn API returned an invalid import response');
        }
        remainingTime();
        if (data?.error?.code === 5) throw new RequestLimitError(retryAfterSeconds(response));
        if (!data || data.error) throw new ImportError('Torn API returned an invalid import response');
        const items: T[] = data[endpoint];
        if (!Array.isArray(items) || items.length > 100 || items.some(item => !item || !Number.isSafeInteger(item.id) || item.id <= 0)) {
          throw new ImportError('Torn API returned invalid import rows');
        }
        pagesFetched++;
        if (items.length) {
          const values = items.map(mapRow);
          let persisted: { id: number }[];
          remainingTime();
          try { persisted = await insertBatch(values, remainingTime); }
          catch {
            failedRows = values.length;
            throw new ImportError('Database write failed', 500);
          }
          inserted += persisted.length;
          duplicates += values.length - persisted.length;
        }
        pages++;
        const next = getNextUrl(data);
        if (next === null) break;
        let nextUrl = validatePaginationUrl(next, endpoint, range);
        let nextFrom = getFromParam(nextUrl)!;
        // Torn's `from` is inclusive: its final page can point back to the
        // current second. A short page cannot hide more rows at that second;
        // probe the remainder rather than declaring a cycle or assuming EOF.
        // A full page must still fail: advancing could skip a saturated second.
        if (nextFrom === cursor && items.length < 100) {
          if (cursor === to) break;
          nextFrom = cursor + 1;
          nextUrl = validatePaginationUrl(`?from=${nextFrom}`, endpoint, range);
        }
        if (visited.has(nextFrom)) throw new ImportError('Torn pagination cursor cycle detected');
        if (nextFrom < cursor) throw new ImportError('Torn pagination cursor moved backwards');
        // `to` is inclusive too: fetch that second before declaring completion.
        if (nextFrom > to) break;
        url = nextUrl;
        resumeFrom = nextFrom;
        remainingTime();
        await delay(Math.min(REQUEST_DELAY, remainingTime()));
      }
      return json({ ok: true, pages, pagesFetched, inserted, duplicates, source, range }, 200);
    } catch (error) {
      const known = error instanceof ImportError || error instanceof RequestLimitError || error instanceof UpstreamError;
      return json({
        ok: false, error: known ? error.message : 'Invalid Torn pagination or import response',
        partial: pages > 0, pages, pagesFetched, inserted, duplicates, failedRows, source, range,
        // The public request contract requires from < to. If the last second
        // failed, replay one preceding second too; inserts are idempotent.
        resume: { from: Math.min(resumeFrom, to - 1), to },
      }, known ? error.status : 502, error instanceof RequestLimitError ? error.retryAfter : undefined);
    }
  };
}
