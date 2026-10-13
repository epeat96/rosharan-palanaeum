import type { RosterFaction } from './roster-state';

export function rosterBase(base: string) { return base.replace(/\/$/, ''); }

export async function checkedRosterJson(response: Response): Promise<unknown> {
  // HTTP status is authoritative, including when a proxy returns HTML instead of JSON.
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.status === 401 ? 'Unauthorized. Please check your authentication.' : 'Request failed. Please retry.'}`);
  try { return await response.json(); }
  catch { throw new Error('Invalid server response. Please retry.'); }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function validMember(value: unknown) {
  return isObject(value) && typeof value.id === 'number' && typeof value.name === 'string'
    && typeof value.position === 'string' && typeof value.level === 'number'
    && typeof value.days_in_faction === 'number' && isObject(value.status)
    && typeof value.status.state === 'string' && isObject(value.last_action)
    && typeof value.last_action.status === 'string' && typeof value.last_action.timestamp === 'number';
}

export async function fetchFactionMembers<T>(faction: RosterFaction, base: string, key: string | null, fetcher: typeof fetch = fetch): Promise<T[]> {
  if (!key) throw new Error('No API key found. Please complete authentication.');
  let response: Response;
  try {
    response = await fetcher(`${rosterBase(base)}/api/torn/faction/${faction.id}/members`, {
      headers: { 'X-Torn-ApiKey': key }, credentials: 'same-origin',
    });
  } catch { throw new Error('Network error fetching roster. Check your connection and retry.'); }
  const data = await checkedRosterJson(response);
  if (isObject(data) && data.error) {
    const error = data.error;
    if (isObject(error)) throw new Error(`Torn error ${error.code ?? ''}: ${error.error ?? 'Request failed.'}`);
    throw new Error(`API error: ${String(error)}`);
  }
  if (!isObject(data) || !Array.isArray(data.members) || !data.members.every(validMember)) {
    throw new Error('Invalid roster response: expected a complete member list. Please retry.');
  }
  return data.members as T[];
}
