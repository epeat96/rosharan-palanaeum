// Deliberately not a JWT: valid only through this fixture's module alias.
export async function verifyJwt(token: string) {
  return token === 'synthetic-role-browser' ? {
    id: 123, name: 'Synthetic Commander', factionId: 55523, position: 'Commander',
    sid: '00000000-0000-4000-8000-000000000123', jti: 'synthetic-token-id',
  } : null;
}
