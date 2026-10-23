const base = import.meta.env.BASE_URL.replace(/\/$/, '');
export const getUserAuth = async (request: Request) => new URL(request.url).pathname === `${base}/login` ? null : ({ id: 999, name: 'Archive fixture', factionId: 55523, position: 'Leader' });
export const getRequestTornKey = async () => { throw new Error('Fixture forbids upstream credentials'); };

export const getRequestSession = async (request: Request) => {
  const auth = await getUserAuth(request);
  return auth ? { auth, actualAuth: auth, sessionId: 'synthetic-fixture', hasCredential: true } : null;
};
