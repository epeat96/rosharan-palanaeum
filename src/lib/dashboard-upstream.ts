import { FAMILY_FACTION_IDS } from './upstream-policy';
import { fetchTornApi } from './torn-api';
import { DashboardSourceError } from './dashboard-service';

/** Uses exactly the existing roster selection and shared owner/concurrency/rate budgets. */
export async function loadDashboardRoster(factionId: number, key: string,
  fetcher: typeof fetchTornApi = fetchTornApi): Promise<unknown> {
  if (!FAMILY_FACTION_IDS.some(id => id === factionId)) throw new DashboardSourceError('permission');
  const response = await fetcher(`https://api.torn.com/v2/faction/${factionId}/members?key=${encodeURIComponent(key)}`, key);
  if (response.status === 401) throw new DashboardSourceError('reconnect');
  if (response.status === 403) throw new DashboardSourceError('permission');
  let data: any;
  try { data = await response.json(); } catch { throw new DashboardSourceError('unavailable'); }
  const code = data?.error?.code;
  if ([1, 2, 10, 13, 18].includes(code)) throw new DashboardSourceError('reconnect');
  if ([7, 16].includes(code)) throw new DashboardSourceError('permission');
  if (!response.ok || data?.error) throw new DashboardSourceError('unavailable');
  return data;
}
