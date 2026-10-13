import assert from 'node:assert/strict';
import test from 'node:test';
import { directClientIdentity, enforceLimitDeployment, UpstreamPolicyError } from '../../src/lib/upstream-policy.ts';
import { readLoginJson, retryAfterHeader } from '../../src/lib/upstream-http.ts';
import { RequestLimitError } from '../../src/lib/request-limits.ts';

const env = { TORN_LIMIT_MODE: 'single-instance' };
test('production requires explicit single-instance attestation and rejects known process fanout', () => {
  assert.throws(() => enforceLimitDeployment({}, true), (e: unknown) => e instanceof UpstreamPolicyError && e.status === 503);
  assert.doesNotThrow(() => enforceLimitDeployment(env, true));
  for (const overrides of [{ WEB_CONCURRENCY: '2' }, { PM2_INSTANCES: 'max' }, { NODE_UNIQUE_ID: '0' }, { TORN_LIMIT_MODE: 'redis' }]) {
    assert.throws(() => enforceLimitDeployment({ ...env, ...overrides }, true), UpstreamPolicyError);
  }
  assert.doesNotThrow(() => enforceLimitDeployment({}, false));
});

test('default shared mode cannot trust addresses; direct mode refuses forwarded identity', () => {
  const request = new Request('http://localhost');
  assert.equal(directClientIdentity(request, () => '127.0.0.1', {}), null);
  const direct = { TORN_CLIENT_IP_MODE: 'direct' };
  assert.match(directClientIdentity(request, () => '127.0.0.1', direct)!, /^[a-f0-9]{64}$/);
  assert.equal(directClientIdentity(request, () => { throw new Error('unavailable'); }, direct), null);
  assert.equal(directClientIdentity(request, () => 'attacker-text', direct), null);
  for (const name of ['forwarded', 'x-forwarded-for', 'x-real-ip']) {
    assert.throws(() => directClientIdentity(new Request('http://localhost', { headers: { [name]: '127.0.0.2' } }), () => '127.0.0.1', direct), (e: unknown) => e instanceof UpstreamPolicyError && e.status === 400);
  }
});

test('login body handles chunked bytes, forged Content-Length, hangs, and disconnects', async () => {
  const request = (body: ReadableStream, headers = {}) => new Request('http://localhost', { method: 'POST', body, duplex: 'half', headers } as RequestInit);
  await assert.rejects(readLoginJson(request(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('12345')); c.close(); } }), { 'Content-Length': '1' }), 4), (e: unknown) => e instanceof UpstreamPolicyError && e.status === 413);
  await assert.rejects(readLoginJson(request(new ReadableStream({ start() {} })), 4, 20), (e: unknown) => e instanceof UpstreamPolicyError && e.status === 408);
  const controller = new AbortController();
  const pending = readLoginJson(new Request('http://localhost', { method: 'POST', body: new ReadableStream({ start() {} }), duplex: 'half', signal: controller.signal } as RequestInit), 4, 1000);
  controller.abort();
  await assert.rejects(pending, (e: unknown) => e instanceof UpstreamPolicyError && e.status === 499);
  assert.deepEqual(await readLoginJson(new Request('http://localhost', { method: 'POST', body: '{"apiKey":"dummy"}' })), { apiKey: 'dummy' });
});

test('Retry-After is bounded and never relays malformed upstream values', () => {
  for (const [value, expected] of [['-1', '60'], ['99999', '3600'], ['0', '1'], ['5', '5'], ['bogus', '60']]) {
    assert.deepEqual(retryAfterHeader(new Response('{}', { status: 429, headers: { 'Retry-After': value } })), { 'Retry-After': expected });
  }
  assert.equal(new RequestLimitError(1).status, 429);
});
