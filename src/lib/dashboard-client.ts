import type { DashboardData, DashboardRoster } from './dashboard-types';
import { warControlsUrl } from './war-controls-state';

export class DashboardRequestError extends Error {
  constructor(public readonly status: number) { super(status === 401 ? 'Sign in again to view your dashboard.' : status === 403 ? 'Family membership is required.' : status === 429 ? 'Too many requests. Wait a minute and retry.' : 'Dashboard unavailable. Check your connection and retry.'); }
}
export function dashboardRosterView(roster: DashboardRoster, now: number): DashboardRoster {
  if (!roster.counts || roster.updatedAt === null) return roster;
  if (now - roster.updatedAt > 900_000) return { ...roster, state: 'unavailable', counts: null, updatedAt: null };
  return now - roster.updatedAt >= 60_000 ? { ...roster, state: 'stale' } : roster;
}
export async function fetchDashboard(base: string, fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<DashboardData> {
  const response = await fetcher(warControlsUrl(base, '/api/dashboard'), { credentials: 'same-origin', cache: 'no-store', signal });
  if (!response.ok) throw new DashboardRequestError(response.status);
  const data = await response.json();
  const r = data?.roster, l = data?.library;
  const timestamp = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
  if (!data?.faction || typeof data.faction.name !== 'string' || !Number.isSafeInteger(data.faction.id)
    || !r || !['fresh', 'stale', 'permission', 'reconnect', 'unavailable'].includes(r.state) || typeof r.source !== 'string'
    || (r.updatedAt !== null && !timestamp(r.updatedAt)) || (r.retryAt !== null && !timestamp(r.retryAt))
    || (r.counts !== null && (!['fresh', 'stale'].includes(r.state) || r.updatedAt === null || !['members', 'online', 'hospitalized'].every(k => timestamp(r.counts[k]))))
    || (['fresh', 'stale'].includes(r.state) && r.counts === null)
    || !l || !['ready', 'unavailable'].includes(l.state) || !Array.isArray(l.reports) || l.reports.length > 3
    || !Array.isArray(l.guides) || l.guides.length > 3
    || !l.reports.every((x: any) => x && typeof x.id === 'string' && /^[a-f0-9-]{36}$/i.test(x.id) && typeof x.name === 'string' && (x.createdAt === null || timestamp(x.createdAt)) && (x.updatedAt === null || timestamp(x.updatedAt)))
    || !l.guides.every((x: any) => x && typeof x.slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x.slug) && typeof x.title === 'string' && timestamp(x.updatedAt))) {
    throw new Error('Cannot load the dashboard. Please try again.');
  }
  return data;
}
