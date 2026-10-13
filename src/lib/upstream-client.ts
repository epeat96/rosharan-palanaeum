import { limitIdentity, RequestLimitError } from './request-limits';
import { createUpstreamFetcher, UpstreamError, validateTornRequest } from './upstream-fetch';

type ProofFlight = { promise: Promise<Response | null>; controller: AbortController; waiters: number; settled: boolean };

/** Bounded, transient deduplication of cold-key proof, never a sleeping rate-limit queue. */
export function createTornClient(upstream: ReturnType<typeof createUpstreamFetcher>, options: {
  maxProofs?: number; maxWaiters?: number; maxWaitersPerKey?: number;
} = {}) {
  const proofs = new Map<string, ProofFlight>();
  let totalWaiters = 0;
  const ownerProof = async (response: Response, key: string): Promise<boolean> => {
    if (!response.ok) return false;
    let data: any;
    try { data = await response.clone().json(); } catch { throw new UpstreamError('Invalid Torn owner proof'); }
    if (data?.error) return false;
    if (!Number.isSafeInteger(data?.profile?.id) || data.profile.id <= 0) throw new UpstreamError('Invalid Torn owner proof');
    upstream.registerKeyOwner(key, data.profile.id);
    return true;
  };
  const prove = async (key: string, signal: AbortSignal): Promise<Response | null> => {
    const response = await upstream(`https://api.torn.com/v2/user?selections=basic,faction&key=${encodeURIComponent(key)}`, key, signal);
    return await ownerProof(response, key) ? null : response;
  };
  const awaitProof = async (key: string, signal?: AbortSignal): Promise<Response | null> => {
    const identity = limitIdentity(key);
    let flight = proofs.get(identity);
    if (totalWaiters >= (options.maxWaiters ?? 64) || (flight?.waiters ?? 0) >= (options.maxWaitersPerKey ?? 8)) throw new RequestLimitError(1);
    if (!flight) {
      if (proofs.size >= (options.maxProofs ?? 32)) throw new RequestLimitError(1);
      const created: ProofFlight = { controller: new AbortController(), promise: Promise.resolve(null), waiters: 0, settled: false };
      created.promise = prove(key, created.controller.signal).finally(() => {
        created.settled = true;
        if (proofs.get(identity) === created) proofs.delete(identity);
      });
      proofs.set(identity, created);
      flight = created;
    }
    flight.waiters++; totalWaiters++;
    let rejectAbort!: (error: unknown) => void;
    const aborted = new Promise<never>((_resolve, reject) => { rejectAbort = reject; });
    const abort = () => rejectAbort(new UpstreamError('Request aborted', 499));
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    try { return await Promise.race([flight.promise, aborted]); }
    finally {
      signal?.removeEventListener('abort', abort);
      flight.waiters--; totalWaiters--;
      // Cancel bootstrap when nobody needs it, while preserving independent active waiters.
      if (!flight.waiters && !flight.settled) {
        flight.controller.abort();
        if (proofs.get(identity) === flight) proofs.delete(identity);
      }
    }
  };
  return {
    fetch: async (url: string, apiKey?: string, signal?: AbortSignal): Promise<Response> => {
      const { parsed, key } = validateTornRequest(url, apiKey);
      if (signal?.aborted) throw new UpstreamError('Request aborted', 499);
      const directProof = parsed.pathname === '/v2/user' && parsed.searchParams.get('selections')?.split(',').includes('basic') &&
        [...parsed.searchParams.keys()].every(name => name === 'key' || name === 'selections');
      if (directProof) {
        // Login supplies the proof itself; never recurse or issue another lookup.
        const response = await upstream(url, key, signal);
        await ownerProof(response, key);
        return response;
      }
      if (!upstream.isKeyOwnerKnown(key)) {
        const failure = await awaitProof(key, signal);
        if (failure) return failure.clone();
      }
      return upstream(url, key, signal);
    },
    registerKeyOwner: upstream.registerKeyOwner,
    forgetKeyOwner: upstream.forgetKeyOwner,
  };
}
