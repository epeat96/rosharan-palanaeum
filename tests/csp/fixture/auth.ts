// Synthetic authentication only for CSP rendering. Never contacts Torn or a database.
export async function getUserAuth(request: Request) {
  return request.headers.get('cookie')?.includes('csp_fixture=member')
    ? { id: 714, name: 'CSP fixture member', factionId: 55523, position: 'Leader' } : null;
}
export const getRequestTornKey = async () => null;
// Production CSP rendering has no development-role session notice.
export const getRequestSession = async () => null;
// Mirror the middleware request identity boundary without loading real auth/DB code.
const requestIds = new WeakMap<Request, string>();
export function authRequestId(request: Request): string {
  const id = requestIds.get(request) ?? crypto.randomUUID();
  requestIds.set(request, id);
  return id;
}
