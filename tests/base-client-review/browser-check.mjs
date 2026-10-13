import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:4518';
const prefix = process.env.BASE_PATH === '/' ? '' : (process.env.BASE_PATH || '').replace(/\/+$/, '');
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext(); // No preinstalled JWT or localStorage auth.
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const requests = [];
  page.on('request', request => {
    if (request.url().includes('/api/auth/')) requests.push({ path: new URL(request.url()).pathname, method: request.method(), body: request.postDataJSON() });
  });
  await page.goto(origin + prefix + '/login');
  await page.locator('#auth-api-key-input').fill('0123456789abcdef');
  const loginResponse = page.waitForResponse(response => response.request().method() === 'POST' && response.url().includes('/api/auth/login'));
  await page.locator('#auth-verify-btn').click();
  const response = await loginResponse;
  assert.equal(response.status(), 200, `AuthGate login submission at ${process.env.BASE_PATH}: ${new URL(response.url()).pathname}`);
  assert.equal(new URL(response.url()).pathname, prefix + '/api/auth/login');
  assert.deepEqual(await response.json(), { success: true, id: 123, name: 'Fixture Archivist', factionId: 55523, factionName: 'Rosharan Alliance', position: 'Leader' });
  const cookie = (await context.cookies()).find(cookie => cookie.name === 'rosharan_jwt');
  assert.ok(cookie?.httpOnly, 'The real handler must establish an HttpOnly session');
  await page.locator('#signed-in').waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('rosharan_player_name')), 'Fixture Archivist');
  const logoutResponse = page.waitForResponse(response => response.request().method() === 'POST' && response.url().includes('/api/auth/logout'));
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  const logout = await logoutResponse;
  assert.equal(logout.status(), 200);
  assert.equal(new URL(logout.url()).pathname, prefix + '/api/auth/logout');
  await page.locator('#auth-api-key-input').waitFor();
  assert.equal((await context.cookies()).some(cookie => cookie.name === 'rosharan_jwt'), false);
  assert.equal(await page.evaluate(() => localStorage.getItem('rosharan_torn_api_key')), null);
  assert.deepEqual(requests, [
    { path: prefix + '/api/auth/login', method: 'POST', body: { apiKey: '0123456789abcdef' } },
    { path: prefix + '/api/auth/logout', method: 'POST', body: null },
  ]);
  assert.deepEqual(errors, []);
  console.log(`Real login/logout passed: base=${process.env.BASE_PATH}, canonical AuthGate/UserProfile POSTs, real JWT cookie, authenticated reload and session removal.`);
} finally {
  await browser.close();
}
