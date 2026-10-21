import { createHash } from 'node:crypto';
import { RequestLimitError } from './request-limits';
import { isFamilyMember, type UserAuth } from './permissions';
import { ROSTER_FACTIONS } from './roster-state';
import type { DashboardCounts, DashboardData, DashboardLibrary, DashboardRoster } from './dashboard-types';

const FRESH_MS = 60_000;
const MAX_STALE_MS = 15 * 60_000;
export class DashboardSourceError extends Error {
  constructor(public readonly kind: 'permission' | 'reconnect' | 'unavailable') { super(kind); }
}
function summarize(payload: unknown): DashboardCounts {
  const members = (payload as { members?: unknown } | null)?.members;
  if (!Array.isArray(members) || members.length > 1000 || !members.every(member => member &&
    typeof member.status?.state === 'string' && typeof member.last_action?.status === 'string')) {
    throw new DashboardSourceError('unavailable');
  }
  return { members: members.length, online: members.filter(m => m.last_action.status === 'Online').length,
    hospitalized: members.filter(m => m.status.state === 'Hospital').length };
}

/** Summary-only, process-local cache. Existing upstream client still owns all Torn budgets. */
export function createDashboardService(options: {
  now?: () => number; loadRoster: (factionId: number, key: string) => Promise<unknown>;
}) {
  const now = options.now ?? Date.now;
  type Entry = { counts: DashboardCounts | null; updatedAt: number | null; retryAt: number;
    state: DashboardRoster['state']; flight?: Promise<DashboardRoster> };
  const cache = new Map<string, Entry>();
  let flights = 0;
  return {
    async read(auth: UserAuth, key: string | null): Promise<DashboardRoster> {
      if (!isFamilyMember(auth)) throw new DashboardSourceError('permission');
      const source = `Torn v2 faction/${auth.factionId}/members`;
      const empty = (state: DashboardRoster['state'], retryAt: number | null = null): DashboardRoster =>
        ({ state, source, counts: null, updatedAt: null, retryAt });
      if (!key) return empty('reconnect');
      const identity = `${auth.id}:${auth.factionId}:${createHash('sha256').update(key).digest('hex')}`;
      let entry = cache.get(identity);
      const view = (item: Entry): DashboardRoster => {
        const usable = item.counts !== null && item.updatedAt !== null && now() - item.updatedAt <= MAX_STALE_MS;
        const fresh = usable && now() - item.updatedAt! < FRESH_MS;
        return { source, state: usable ? fresh ? 'fresh' : 'stale' : item.state === 'fresh' || item.state === 'stale' ? 'unavailable' : item.state,
          counts: usable ? item.counts : null, updatedAt: usable ? item.updatedAt : null, retryAt: item.retryAt };
      };
      if (entry?.flight) return entry.flight;
      if (entry && now() < entry.retryAt) return view(entry);
      if (flights >= 16) return entry ? view(entry) : empty('unavailable', now() + FRESH_MS);
      if (!entry) {
        if (cache.size >= 256) {
          const oldest = [...cache].find(([, item]) => !item.flight)?.[0];
          if (oldest === undefined) return empty('unavailable', now() + FRESH_MS);
          cache.delete(oldest);
        }
        entry = { counts: null, updatedAt: null, retryAt: 0, state: 'unavailable' };
        cache.set(identity, entry);
      }
      const target = entry;
      flights++;
      // Install before running the loader, including synchronously failing loaders.
      target.flight = Promise.resolve().then(async () => {
        try {
          target.counts = summarize(await options.loadRoster(auth.factionId, key));
          target.updatedAt = now(); target.state = 'fresh';
        } catch (error) {
          target.state = error instanceof DashboardSourceError ? error.kind : 'unavailable';
          if (target.state === 'permission' || target.state === 'reconnect') {
            target.counts = null; target.updatedAt = null;
          }
        }
        target.retryAt = now() + FRESH_MS;
        return view(target);
      }).finally(() => { delete target.flight; flights--; });
      return target.flight;
    },
  };
}

export function createDashboardHandler(dependencies: {
  authenticate: (request: Request) => Promise<UserAuth | null>;
  credential: (request: Request) => Promise<string | null>;
  roster: (auth: UserAuth, key: string | null) => Promise<DashboardRoster>;
  library: (auth: UserAuth) => Promise<DashboardLibrary>;
}) {
  return async (request: Request): Promise<Response> => {
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
    if (new URL(request.url).search) return json({ error: 'Dashboard does not accept query options' }, 400);
    try {
      const auth = await dependencies.authenticate(request);
      if (!auth) return json({ error: 'Sign in again to view your dashboard' }, 401);
      if (!isFamilyMember(auth)) return json({ error: 'Family membership required' }, 403);
      const key = await dependencies.credential(request);
      const [roster, library] = await Promise.all([
        dependencies.roster(auth, key),
        dependencies.library(auth).then(data => ({ ...data, state: 'ready' as const }))
          .catch(() => ({ state: 'unavailable' as const, reports: [], guides: [] })),
      ]);
      const data: DashboardData = { faction: { id: auth.factionId, name: ROSTER_FACTIONS.find(f => f.id === auth.factionId)!.name }, roster, library };
      return json(data);
    } catch (error) {
      if (error instanceof RequestLimitError) {
        const response = json({ error: 'Too many requests. Wait and retry.' }, 429);
        response.headers.set('Retry-After', String(error.retryAfter));
        return response;
      }
      return json({ error: 'Dashboard is unavailable. Please retry.' }, 503);
    }
  };
}
