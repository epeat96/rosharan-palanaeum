// Run against a local server using the same dummy JWT_SECRET; never point this at production.
import assert from 'node:assert/strict';
import { signJwt } from '../../src/lib/jwt';

const origin = process.env.AUTHORIZATION_TEST_ORIGIN || 'http://127.0.0.1:4502';
assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const base = (process.env.BASE_PATH || '').replace(/\/$/, '');
const request = (path: string, init?: RequestInit) => {
  const headers = new Headers(init?.headers);
  headers.set('Origin', origin);
  return fetch(`${origin}${base}${path}`, { redirect: 'manual', ...init, headers });
};
const member = await signJwt({ id: 123, name: 'Disposable Archivist', factionId: 55523, position: 'Member' });
const leader = await signJwt({ id: 123, name: 'Disposable Leader', factionId: 55523, position: 'Leader' });
const outsider = await signJwt({ id: 123, name: 'Outsider', factionId: 99999, position: 'Leader' });
const cookie = (token: string) => ({ Cookie: `rosharan_jwt=${token}` });

for (const path of ['/', '/guides/example', '/guides/example/edit', '/guides/new', '/war/accolades?from=1&to=2', '/admin', '/roster', '/tools/dashboard']) {
  const response = await request(path);
  assert.equal(response.status, 302, path);
  assert.equal(response.headers.get('Location'), `${base}/login`, path);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.doesNotMatch(await response.text(), /SQL|SELECT|Info & Guides|War Accolades|Access Control/);
}
for (const path of ['/api/war/report?from=1&to=2', '/api/war/reports', '/api/war/reports/example', '/api/admin/users', '/api/users/me']) {
  for (const headers of [undefined, cookie(outsider)]) {
    const response = await request(path, { headers });
    assert.equal(response.status, 401, path);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    const body = await response.json();
    assert.equal(body.error, 'Unauthorized');
    assert.equal(body.requestId, response.headers.get('X-Request-Id'));
  }
}
for (const [path, method, body] of [
  ['/api/war/reports', 'POST', { name: 'smoke', data: {} }],
  ['/api/war/reports/smoke', 'DELETE', undefined],
  ['/api/admin/users', 'POST', { userId: 456, can_edit_guides: true }],
] as const) {
  const response = await request(path, { method, headers: { ...cookie(member), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  assert.equal(response.status, 403, path);
}
for (const token of [member, leader]) {
  const response = await request('/api/war/init-db', { method: 'POST', headers: cookie(token) });
  assert.equal(response.status, 410);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
}
for (const token of [member, leader]) {
  const response = await request('/war', { headers: cookie(token) });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, new RegExp(`href="${base}/war"`));
  assert.doesNotMatch(html, new RegExp(`${base}//`));
}
for (const path of ['/api/war/report?from=1&to=2', '/api/war/reports', '/api/users/me']) {
  const response = await request(path, { headers: cookie(member) });
  assert.equal(response.status, 500, path);
  const body = await response.json();
  assert.equal(body.error, 'Unable to complete request');
  assert.equal(body.requestId, response.headers.get('X-Request-Id'));
  assert.doesNotMatch(JSON.stringify(body), /SQL|SELECT|postgres|dummy|ECONN|stack/);
}
const accolades = await request('/war/accolades?reportName=smoke', { headers: cookie(member) });
assert.equal(accolades.status, 500);
const html = await accolades.text();
assert.match(html, /Unable to load accolades/);
assert.match(html, new RegExp(`href="${base}/war"`));
assert.doesNotMatch(html, /SELECT|ECONN|postgresql/);
for (const path of ['/', '/guides/example', '/guides/new', '/guides/example/edit']) {
  const response = await request(path, { headers: cookie(member) });
  assert.equal(response.status, 500, path);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.doesNotMatch(await response.text(), /SELECT|ECONN|postgresql|dummy:dummy|node_modules.*pg/);
}
const login = await request('/login');
assert.equal(login.status, 200);
assert.equal(login.headers.get('Cache-Control'), 'private, no-store');
const loginHtml = await login.text();
assert.match(loginHtml, /Sealed Archive/);
assert.match(loginHtml, new RegExp(`href="${base}/favicon.svg"`));
assert.doesNotMatch(loginHtml, /Info &amp; Guides|guide-edit-btn|Access Control|<main/);
assert.equal((await request('/login', { headers: cookie(member) })).headers.get('Location'), `${base}/`);
assert.equal((await request('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 400);
assert.equal((await request('/api/auth/logout', { method: 'POST' })).status, 200);
assert.equal((await request('/favicon.svg')).status, 200);
console.log(`Authorization HTTP smoke passed at ${origin}${base}: private SSR/API gates, roles, no-store, migration retirement, sanitized DB failures, login/assets, and base links`);
