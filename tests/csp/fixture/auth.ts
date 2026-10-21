// Synthetic authentication only for CSP rendering. Never contacts Torn or a database.
export async function getUserAuth(request: Request) {
  return request.headers.get('cookie')?.includes('csp_fixture=member')
    ? { id: 714, name: 'CSP fixture member', factionId: 55523, position: 'Leader' } : null;
}
export const getRequestTornKey = async () => null;
