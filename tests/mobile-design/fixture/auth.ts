const base = import.meta.env.BASE_URL.replace(/\/$/, '');
export const getUserAuth = async (request: Request) => new URL(request.url).pathname === `${base}/login` ? null : ({ id: 999, name: 'Synthetic leader', factionId: 55523, position: 'Leader' });
// The presentation fixture has no actual session or local role to display.
export const getRequestSession = async () => null;
