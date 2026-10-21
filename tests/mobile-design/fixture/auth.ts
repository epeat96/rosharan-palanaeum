export const getUserAuth = async (request: Request) => new URL(request.url).pathname === '/login' ? null : ({ id: 999, name: 'Synthetic leader', factionId: 55523, position: 'Leader' });
