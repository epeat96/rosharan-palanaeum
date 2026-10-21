import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCsp } from '../../src/lib/csp-policy.mjs';

test('preserves Astro SSR hashes and enforces a single complete production policy', () => {
  const response = new Response('page', { headers: { 'Content-Security-Policy': "script-src 'self' 'sha256-YWJj'; style-src 'self' 'unsafe-inline'" } });
  applyCsp(response, { base: '/palanaeum/', dev: false });
  const policy = response.headers.get('Content-Security-Policy')!;
  assert.match(policy, /script-src 'self' 'sha256-YWJj'/);
  assert.doesNotMatch(policy.match(/script-src[^;]*/)![0], /unsafe-inline|unsafe-eval/);
  for (const directive of ["object-src 'none'", "frame-src 'none'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'", "connect-src 'self'", 'report-uri /palanaeum/api/csp-report']) assert.ok(policy.includes(directive), directive);
  assert.equal(response.headers.get('Content-Security-Policy-Report-Only'), null);
});

test('observational runtime mode moves the generated policy without leaving enforcement behind', () => {
  const response = new Response(null, { headers: { 'Content-Security-Policy': "script-src 'self' 'sha256-YWJj'" } });
  applyCsp(response, { base: '/', dev: false, mode: 'report-only' });
  assert.equal(response.headers.get('Content-Security-Policy'), null);
  assert.match(response.headers.get('Content-Security-Policy-Report-Only')!, /sha256-YWJj/);
});

test('unknown modes fail secure and Vite inline/websocket permissions remain dev-only', () => {
  for (const mode of [undefined, 'disabled', 'REPORT-ONLY', '']) {
    const response = new Response(); applyCsp(response, { base: '/', dev: false, mode });
    assert.match(response.headers.get('Content-Security-Policy')!, /script-src 'self'/);
    assert.doesNotMatch(response.headers.get('Content-Security-Policy')!.match(/script-src[^;]*/)![0], /unsafe-inline/);
    assert.doesNotMatch(response.headers.get('Content-Security-Policy')!, /unsafe-eval|ws:|api.torn.com/);
  }
  const response = new Response(); applyCsp(response, { base: '/', dev: true });
  assert.match(response.headers.get('Content-Security-Policy')!, /script-src 'self' 'unsafe-inline'/);
  assert.match(response.headers.get('Content-Security-Policy')!, /connect-src 'self' ws: wss:/);
});
