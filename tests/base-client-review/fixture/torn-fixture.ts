import assert from 'node:assert/strict';

export async function fetchTornApiForRequest(url: string, key: string) {
  assert.equal(key, '0123456789abcdef');
  assert.equal(url, 'https://api.torn.com/v2/user?selections=basic,faction&key=0123456789abcdef');
  return Response.json({
    profile: { id: 123, name: 'Fixture Archivist' },
    faction: { id: 55523, name: 'Rosharan Alliance', position: 'Leader' },
  });
}
export function registerTornKeyOwner(key: string, id: number) {
  assert.equal(key, '0123456789abcdef');
  assert.equal(id, 123);
}
