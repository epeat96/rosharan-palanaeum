import type { UserAuth } from './permissions';

export const DEV_ROLE_COOKIE = 'rosharan_dev_role';
export const DEV_ROLES = ['Recruit', 'Squire', 'Knight', 'Bondsmith', 'Commander', 'Lord Commander', 'Leader', 'Co-leader', 'Member', 'actual'] as const;
export type DevRole = typeof DEV_ROLES[number];
export function isDevRole(value: unknown): value is DevRole {
  return typeof value === 'string' && DEV_ROLES.some(role => role === value);
}

/** Never trust proxy headers or cookies to enable this development capability. */
export function isLocalDevelopment(request: Request): boolean {
  if (process.env.NODE_ENV === 'production' || import.meta.env?.PROD === true) return false;
  if (process.env.NODE_ENV !== 'development' && import.meta.env?.DEV !== true) return false;
  if (['Forwarded', 'X-Forwarded-Host'].some(header => request.headers.has(header))) return false;
  return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(request.url).hostname);
}

function selectedRole(request: Request): DevRole {
  const cookies = (request.headers.get('Cookie') ?? '').split(';')
    .map(cookie => cookie.trim()).filter(cookie => cookie.startsWith(`${DEV_ROLE_COOKIE}=`));
  if (cookies.length !== 1) return 'Leader';
  try {
    const value = decodeURIComponent(cookies[0].slice(DEV_ROLE_COOKIE.length + 1));
    return isDevRole(value) ? value : 'Leader';
  } catch { return 'Leader'; }
}

/** Call only after resolving a real session; the returned copy never enters storage. */
export function getDevRoleState(request: Request, actual: UserAuth) {
  if (!isLocalDevelopment(request)) return null;
  const selection = selectedRole(request);
  return { selection, actualPosition: actual.position,
    effectivePosition: selection === 'actual' ? actual.position : selection };
}

export function effectiveUserAuth(request: Request, actual: UserAuth): UserAuth {
  const state = getDevRoleState(request, actual);
  return state ? { ...actual, position: state.effectivePosition } : actual;
}

export function isSameOriginMutation(request: Request): boolean {
  return request.headers.get('Origin') === new URL(request.url).origin
    && !['cross-site', 'same-site'].includes(request.headers.get('Sec-Fetch-Site') ?? '');
}

export function devRoleCookie(role: DevRole, request: Request, base = '/'): string {
  const path = `${base.replace(/\/$/, '')}/`;
  return `${DEV_ROLE_COOKIE}=${encodeURIComponent(role)}; Path=${path}; HttpOnly; SameSite=Strict; Max-Age=2592000${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;
}
