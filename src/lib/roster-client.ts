import type { RosterFaction } from './roster-state';

export function rosterBase(base: string) { return base.replace(/\/$/, ''); }

export async function checkedRosterJson(response: Response): Promise<unknown> {
  // HTTP status is authoritative, including when a proxy returns HTML instead of JSON.
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.status === 401 ? 'Unauthorized. Please check your authentication.' : 'Request failed. Please retry.'}`);
  try { return await response.json(); }
  catch { throw new Error('Invalid server response. Please retry.'); }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const safeInteger = (value: unknown, min: number) => typeof value === 'number' && Number.isSafeInteger(value) && value >= min;
const text = (value: unknown, max: number, nonempty = true) => typeof value === 'string' && value.length <= max
  && (!nonempty || value.trim().length > 0) && !/[\u0000-\u001f\u007f]/.test(value);
const unsafeGroups = new Set(Object.getOwnPropertyNames(Object.prototype));

function validMember(value: unknown) {
  return isObject(value) && safeInteger(value.id, 1) && text(value.name, 100)
    && text(value.position, 100) && !unsafeGroups.has(value.position as string)
    && safeInteger(value.level, 1) && (value.level as number) <= 100
    && safeInteger(value.days_in_faction, 0) && isObject(value.status)
    && text(value.status.state, 50) && text(value.status.description, 1000, false)
    && isObject(value.last_action) && ['Online', 'Idle', 'Offline'].includes(value.last_action.status as string)
    && text(value.last_action.relative, 200, false) && safeInteger(value.last_action.timestamp, 0)
    && typeof value.is_on_wall === 'boolean' && typeof value.is_in_oc === 'boolean';
}

export async function fetchFactionMembers<T>(faction: RosterFaction, base: string, _legacyKey: string | null = null, fetcher: typeof fetch = fetch): Promise<T[]> {
  let response: Response;
  try {
    response = await fetcher(`${rosterBase(base)}/api/torn/faction/${faction.id}/members`, {
      credentials: 'same-origin', cache: 'no-store',
    });
  } catch { throw new Error('Network error fetching roster. Check your connection and retry.'); }
  const data = await checkedRosterJson(response);
  if (isObject(data) && data.error) {
    const error = data.error;
    if (isObject(error)) throw new Error(`Torn error ${error.code ?? ''}: ${error.error ?? 'Request failed.'}`);
    throw new Error(`API error: ${String(error)}`);
  }
  if (!isObject(data) || !Array.isArray(data.members) || !data.members.every(validMember) || data.members.length > 1000
    || new Set(data.members.map(member => member.id)).size !== data.members.length) {
    throw new Error('Invalid roster response: expected a complete member list. Please retry.');
  }
  return data.members as T[];
}
