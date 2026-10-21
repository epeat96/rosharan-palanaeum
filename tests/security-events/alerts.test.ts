import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSecurityAlerts } from '../../src/lib/security-alerts';
import { createSecurityEventRecorder, type SecurityEvent } from '../../src/lib/security-events';
const requestId = '11111111-1111-4111-8111-111111111111';
const denied: SecurityEvent = { event: 'auth', action: 'login', outcome: 'denied', requestId };
const purge: SecurityEvent = { event: 'purge', action: 'raw_data_purge', outcome: 'success', requestId, actorId: 42,
  factionId: 55523, scope: { type: 'faction', from: 1, to: 2, attacks: 3, revives: 4 } };
const url = 'https://alerts.example.invalid/SECRET_ENDPOINT?token=SECRET_TOKEN';

test('repeated denials alert only at threshold and cooldown limits concurrent requests globally', async () => {
  let now = 0;
  const delivered: unknown[] = [];
  const alert = createSecurityAlerts({ url, now: () => now, fetch: async (_input, init) => {
    assert.equal(init?.redirect, 'error');
    assert.equal(init?.method, 'POST');
    assert.equal(new Headers(init?.headers).get('content-type'), 'application/json');
    delivered.push(JSON.parse(String(init?.body))); return new Response(null, { status: 204 });
  } });
  const record = createSecurityEventRecorder({ sink: async () => {}, alert });
  for (let i = 0; i < 4; i++) await record(denied);
  assert.equal(delivered.length, 0);
  await Promise.all(Array.from({ length: 20 }, () => record(denied)));
  assert.equal(delivered.length, 1);
  assert.deepEqual(delivered[0], { version: 1, event: 'security_alert', reason: 'repeated_denials', count: 5,
    source: { event: 'auth', action: 'login', outcome: 'denied', requestId } });
  now = 60001;
  for (let i = 0; i < 5; i++) await record(denied);
  assert.equal(delivered.length, 2);
  assert.doesNotMatch(JSON.stringify(delivered), /SECRET|https:/);
});

test('denial window expires and success/failure cannot accumulate as denials', async () => {
  let now = 0;
  const delivered: unknown[] = [];
  const alert = createSecurityAlerts({ url, now: () => now, fetch: async (_input, init) => {
    delivered.push(JSON.parse(String(init?.body))); return new Response(null, { status: 204 });
  } });
  const record = createSecurityEventRecorder({ sink: async () => {}, alert });
  for (let i = 0; i < 4; i++) await record(denied);
  now = 300001;
  await record(denied);
  for (let i = 0; i < 6; i++) await record({ ...denied, outcome: i % 2 ? 'success' : 'failure' });
  assert.equal(delivered.length, 0);
});

test('successful purge and permission change alert immediately with safe scope and identity', async () => {
  let now = 0;
  const delivered: any[] = [];
  const record = createSecurityEventRecorder({ sink: async () => {}, alert: createSecurityAlerts({ url, now: () => now,
    fetch: async (_input, init) => { delivered.push(JSON.parse(String(init?.body))); return new Response(null, { status: 204 }); } }) });
  await record({ ...purge, body: 'SECRET', scope: { ...purge.scope, secretUrl: url } } as SecurityEvent);
  assert.equal(delivered[0].reason, 'destructive_operation');
  assert.deepEqual(delivered[0].source, purge);
  now = 60001;
  await record({ event: 'permission', action: 'guide_edit_grant', outcome: 'success', requestId, actorId: 42,
    scope: { type: 'family', targetActorId: 99 } });
  assert.equal(delivered[1].reason, 'permission_change');
  assert.doesNotMatch(JSON.stringify(delivered), /SECRET|https:/);
});

test('delivery errors/statuses emit fixed diagnostics and cooldown prevents retry floods', async () => {
  for (const fetch of [async () => { throw Error(url); }, async () => new Response('SECRET_BODY', { status: 302 }),
    async () => new Response('SECRET_BODY', { status: 500 })]) {
    const lines: string[] = [];
    let calls = 0;
    const alert = createSecurityAlerts({ url, fetch: async () => { calls++; return fetch(); } });
    const record = createSecurityEventRecorder({ sink: async () => {}, stderr: line => { lines.push(line); }, alert });
    await record(purge); await record(purge);
    assert.equal(calls, 1);
    assert.deepEqual(lines.map(line => JSON.parse(line).code), ['alert_failed']);
    assert.doesNotMatch(lines.join(''), /SECRET|example|https:/);
  }
});

test('timeout bounds even a network adapter that never resolves and aborts the signal', async () => {
  let signal: AbortSignal | null | undefined;
  const lines: string[] = [];
  const alert = createSecurityAlerts({ url, timeoutMs: 20, fetch: async (_input, init) => {
    signal = init?.signal; return new Promise(() => {});
  } });
  const record = createSecurityEventRecorder({ sink: async () => {}, stderr: line => { lines.push(line); }, alert });
  const start = Date.now();
  await record(purge);
  assert.ok(Date.now() - start < 1000);
  assert.equal(signal?.aborted, true);
  assert.equal(JSON.parse(lines[0]).code, 'alert_failed');
});

test('adapter rejects unsafe destination/protocol and invalid limits without including secrets', () => {
  for (const candidate of ['http://example.invalid/SECRET', 'https://user:SECRET@example.invalid', 'not-SECRET', 'file:///SECRET']) {
    assert.throws(() => createSecurityAlerts({ url: candidate }), error => error instanceof Error && !error.message.includes('SECRET'));
  }
  for (const options of [{ timeoutMs: 5001 }, { denialThreshold: 0 }, { cooldownMs: 0 }, { windowMs: Infinity }]) {
    assert.throws(() => createSecurityAlerts({ url, ...options }));
  }
});

test('destructive guide deletion and report replacement/archive use same bounded alert path', async () => {
  const delivered: any[] = [];
  let now = 0;
  const record = createSecurityEventRecorder({ sink: async () => {}, alert: createSecurityAlerts({ url, cooldownMs: 1, now: () => now,
    fetch: async (_input, init) => { delivered.push(JSON.parse(String(init?.body))); return new Response(null, { status: 204 }); } }) });
  for (const [event, action] of [['guide', 'guide_delete'], ['report', 'report_replace'], ['report', 'report_archive']] as const) {
    now++;
    await record({ event, action, outcome: 'success', requestId });
  }
  assert.deepEqual(delivered.map(alert => alert.reason), ['destructive_operation', 'destructive_operation', 'destructive_operation']);
});
