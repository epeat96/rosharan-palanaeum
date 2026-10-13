// Explicit standalone smoke against an owned local fixture; never production.
import assert from 'node:assert/strict';
import { SignJWT } from 'jose';
const origin = process.env.INTEGRATION_TEST_ORIGIN || 'http://127.0.0.1:4514';
assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):4514$/);
const base = (process.env.BASE_PATH || '/').replace(/\/$/, '');
assert.ok(base === '' || base === '/palanaeum');
const secret = process.env.JWT_SECRET;
assert.ok(secret, 'Use the local fixture signing secret');
const token = (position: string, factionId = 55523) => new SignJWT({ id: 714, name: 'Fixture', factionId, position })
  .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('5m').sign(new TextEncoder().encode(secret));
const member = await token('Member'), leader = await token('Leader'), outsider = await token('Leader', 999);
const request = (path: string, jwt?: string, body?: unknown, key?: string) => fetch(`${origin}${base}${path}`, {
  redirect: 'manual', method: body === undefined ? 'GET' : 'POST',
  headers: { Origin: origin, 'Content-Type': 'application/json', ...(jwt ? { Cookie: `rosharan_jwt=${jwt}` } : {}), ...(key ? { 'X-Torn-ApiKey': key } : {}) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const privateResponse = (response: Response) => {
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.match(response.headers.get('Vary') || '', /Cookie/);
};
for (const path of ['/', '/war', '/admin', '/guides/new']) {
  const response = await request(path); privateResponse(response);
  assert.equal(response.status, 302); assert.equal(response.headers.get('Location'), `${base}/login`);
}
for (const jwt of [undefined, outsider]) {
  for (const path of ['/api/war/report?from=1&to=2', '/api/war/get-war-times?warId=42', '/api/war/reports', '/api/users/me']) {
    const response = await request(path, jwt); privateResponse(response); assert.equal(response.status, 401);
    const data = await response.json(); assert.equal(data.requestId, response.headers.get('X-Request-Id'));
  }
}
for (const path of ['/api/war/reports', '/api/war/payouts']) {
  const response = await request(path, member, { name: 'must-not-write', data: {} });
  privateResponse(response); assert.equal(response.status, 403);
}
for (const jwt of [member, leader]) {
  const retired = await request('/api/war/init-db', jwt, {}); privateResponse(retired); assert.equal(retired.status, 410);
  const page = await request('/war', jwt); privateResponse(page); assert.equal(page.status, 200);
  assert.doesNotMatch(await page.text(), /href="\/\/|\/palanaeum\/\//);
}
const invalid = await request('/api/war/report?from=3&to=2', member); privateResponse(invalid); assert.equal(invalid.status, 400);
const data = await invalid.json(); assert.equal(data.requestId, invalid.headers.get('X-Request-Id'));
const login = await request('/login'); privateResponse(login); assert.equal(login.status, 200);
assert.doesNotMatch(await login.text(), /<main|Info &amp; Guides|Access Control/);
assert.equal((await request('/favicon.svg')).status, 200);

const rejectedImport = await request('/api/war/fetch-attacks', member, { from: 1, to: 100 }, 'invalid-key!');
assert.equal(rejectedImport.status, 400); privateResponse(rejectedImport);
const importData = await rejectedImport.json();
assert.equal(importData.ok, false); assert.equal(importData.partial, false); assert.equal(importData.inserted, 0);
assert.equal(importData.failedRows, 0); assert.deepEqual(importData.resume, { from: 1, to: 100 });
assert.equal(importData.requestId, rejectedImport.headers.get('X-Request-Id'));
console.log(`Integrated HTTP contracts passed at ${origin}${base || '/'}: private gates, member/leader/outsider policy, retired migrations, canonical routes and correlation errors`);
