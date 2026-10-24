import type { RosterFaction } from './roster-state';

export function rosterBase(base: string) { return base.replace(/\/$/, ''); }

export async function checkedRosterJson(response: Response): Promise<unknown> {
  // HTTP status is authoritative, including when a proxy returns HTML instead of JSON.
  if (!response.ok) throw new Error(response.status === 401 ? 'Sign in again to load this list.' : response.status === 403 ? 'You do not have access to this list.' : response.status === 429 ? 'Too many requests. Wait a minute and try again.' : 'Cannot load this list right now. Please try again.');
  try { return await response.json(); }
  catch { throw new Error('Cannot read this list. Please try again.'); }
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
  } catch { throw new Error('Cannot connect to Torn. Check your connection and try again.'); }
  const data = await checkedRosterJson(response);
  if (isObject(data) && data.error) {
    const error = data.error;
    if (isObject(error) && [2, 16].includes(Number(error.code))) throw new Error('Torn rejected this key. Check the key and sign in again.');
    if (isObject(error) && Number(error.code) === 5) throw new Error('Torn is busy. Wait a minute and try again.');
    throw new Error('Torn could not load this roster. Check your key permissions and try again.');
  }
  if (!isObject(data) || !Array.isArray(data.members) || !data.members.every(validMember) || data.members.length > 1000
    || new Set(data.members.map(member => member.id)).size !== data.members.length) {
    throw new Error('Cannot read the member list. Please try again.');
  }
  return data.members as T[];
}
