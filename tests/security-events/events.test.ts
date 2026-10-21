import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSecurityEventRecorder, securityRequestId, type SecurityEvent } from '../../src/lib/security-events';

const requestId = '11111111-1111-4111-8111-111111111111';
const base: SecurityEvent = { event: 'purge', action: 'raw_data_purge', outcome: 'success', requestId, actorId: 42, factionId: 55523 };

test('recorder emits only safe allowlisted identity, scope and correlation, stripping nested secrets', async () => {
  const lines: string[] = [];
  const record = createSecurityEventRecorder({ sink: async line => { lines.push(line); }, now: () => Date.UTC(2026, 9, 21) });
  await record({ ...base, token: 'SECRET_TOKEN', url: 'https://private.example/SECRET_URL', name: 'PERSONAL_DATA',
    body: { apiKey: 'SECRET_KEY' }, scope: { type: 'faction', from: 1, to: 2, attacks: 3, revives: 4, targetActorId: 99, cookie: 'SECRET_COOKIE' } } as SecurityEvent);
  assert.deepEqual(JSON.parse(lines[0]), { version: 1, timestamp: '2026-10-21T00:00:00.000Z', ...base,
    scope: { type: 'faction', from: 1, to: 2, targetActorId: 99, attacks: 3, revives: 4 } });
  assert.doesNotMatch(lines.join(''), /SECRET|PERSONAL_DATA|private.example/);
});

test('recorder omits unsafe IDs and counters and replaces untrusted correlation text', async () => {
  const lines: string[] = [];
  const record = createSecurityEventRecorder({ sink: async line => { lines.push(line); } });
  await record({ ...base, actorId: 'secret', factionId: -1, requestId: 'Bearer SECRET\ncookie=TOKEN', scope: {
    type: 'faction', from: -1, to: Infinity, attacks: -5, revives: 'SECRET', targetActorId: 0,
  } } as unknown as SecurityEvent);
  const result = JSON.parse(lines[0]);
  assert.equal(result.actorId, undefined);
  assert.equal(result.factionId, undefined);
  assert.deepEqual(result.scope, { type: 'faction' });
  assert.match(result.requestId, /^[a-f0-9-]{36}$/);
  assert.doesNotMatch(lines[0], /SECRET|TOKEN|Bearer/);
  assert.equal(securityRequestId(requestId), requestId);
});

test('invalid event/action/outcome combinations are suppressed with fixed diagnostics', async () => {
  const lines: string[] = [];
  const record = createSecurityEventRecorder({ sink: async line => { lines.push(line); }, stderr: line => { lines.push(line); } });
  for (const event of [{ ...base, event: 'SECRET' }, { ...base, event: 'auth' }, { ...base, outcome: 'SECRET' }]) {
    await record(event as SecurityEvent);
  }
  assert.equal(lines.length, 3);
  for (const line of lines) assert.equal(JSON.parse(line).code, 'invalid_event');
  assert.doesNotMatch(lines.join(''), /SECRET|raw_data_purge/);
});

test('sink failure falls back to redacted event and fixed diagnostic without rejecting committed work', async () => {
  const lines: string[] = [];
  const record = createSecurityEventRecorder({ sink: async () => { throw Error('SECRET/path?key=KEY'); }, stderr: line => { lines.push(line); } });
  await assert.doesNotReject(record(base));
  assert.equal(JSON.parse(lines[0]).code, 'audit_sink_failed');
  assert.equal(JSON.parse(lines[1]).requestId, requestId);
  assert.doesNotMatch(lines.join(''), /SECRET|KEY|path/);
});

test('stderr and alert failures cannot escape or serialize secret-bearing errors', async () => {
  const record = createSecurityEventRecorder({ sink: async () => { throw Error('SECRET'); }, stderr: () => { throw Error('SECRET'); },
    alert: async () => { throw Error('SECRET_URL'); } });
  await assert.doesNotReject(record(base));
});

test('configured recorder uses JSONL with safe retention configuration and webhook only when opted in', async t => {
  const { mkdtemp, readFile, rm, realpath } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createConfiguredSecurityRecorder } = await import('../../src/lib/security-events');
  const root = await realpath(await mkdtemp(join(tmpdir(), 'audit-config-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const lines: string[] = [];
  const delivered: unknown[] = [];
  const record = createConfiguredSecurityRecorder({ SECURITY_AUDIT_DIR: join(root, 'private'),
    SECURITY_ALERT_WEBHOOK_URL: 'https://operator.invalid/SECRET' }, { now: () => Date.UTC(2026, 9, 21), stderr: line => { lines.push(line); },
    fetch: async (_input, init) => { delivered.push(JSON.parse(String(init?.body))); return new Response(null, { status: 204 }); } });
  await record(base);
  assert.equal(JSON.parse(await readFile(join(root, 'private', 'security-2026-10-21.jsonl'), 'utf8')).actorId, 42);
  assert.equal(delivered.length, 1);
  assert.equal(lines.length, 0);
});

test('invalid audit and alert settings fail safely to stderr without exposing configuration', async () => {
  const { createConfiguredSecurityRecorder } = await import('../../src/lib/security-events');
  for (const env of [{ SECURITY_AUDIT_DIR: 'SECRET_PATH', SECURITY_ALERT_WEBHOOK_URL: 'SECRET_URL' },
    { SECURITY_AUDIT_DIR: '/private/SECRET', SECURITY_AUDIT_RETENTION_DAYS: 'BAD_SECRET' }]) {
    const lines: string[] = [];
    const record = createConfiguredSecurityRecorder(env, { stderr: line => { lines.push(line); }, fetch: async () => { throw Error('must never contact network'); } });
    await record(base);
    assert.equal(JSON.parse(lines.at(-1)!).action, 'raw_data_purge');
    assert.ok(lines.some(line => JSON.parse(line).code === 'audit_config_invalid'));
    assert.doesNotMatch(lines.join(''), /SECRET|private|http/);
  }
});

test('guide/report mutation schema strips content and rejects cross-event actions', async () => {
  const lines: string[] = [];
  const record = createSecurityEventRecorder({ sink: async line => { lines.push(line); }, stderr: line => { lines.push(line); } });
  for (const [event, action] of [['guide', 'guide_create'], ['guide', 'guide_update'], ['guide', 'guide_delete'],
    ['report', 'report_create'], ['report', 'report_replace'], ['report', 'report_version'], ['report', 'report_archive'], ['report', 'report_restore']] as const) {
    await record({ event, action, outcome: 'success', actorId: 42, factionId: 55523, requestId,
      name: 'SECRET_NAME', snapshot: { credential: 'SECRET_TOKEN' } } as unknown as SecurityEvent);
  }
  assert.deepEqual(lines.map(line => JSON.parse(line).action), ['guide_create', 'guide_update', 'guide_delete', 'report_create',
    'report_replace', 'report_version', 'report_archive', 'report_restore']);
  await record({ event: 'guide', action: 'report_create', outcome: 'success', requestId } as unknown as SecurityEvent);
  assert.equal(JSON.parse(lines.at(-1)!).code, 'invalid_event');
  assert.doesNotMatch(lines.join(''), /SECRET|credential|snapshot|name/);
});

test('default sink writes structured JSON stderr and both unavailable sinks explicitly lose only sanitized event', async () => {
  const lines: string[] = [];
  await createSecurityEventRecorder({ stderr: line => { lines.push(line); } })(base);
  assert.equal(JSON.parse(lines[0]).event, 'purge');
  let attempts = 0;
  await createSecurityEventRecorder({ sink: async () => { throw Error('SECRET'); }, stderr: () => { attempts++; throw Error('SECRET'); } })(base);
  assert.equal(attempts, 2);
});

test('configured real sink daily-cap failure preserves a sanitized fallback event and exposes no path', async t => {
  const { mkdtemp, rm, realpath } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createConfiguredSecurityRecorder } = await import('../../src/lib/security-events');
  const root = await realpath(await mkdtemp(join(tmpdir(), 'audit-SECRET-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const lines: string[] = [];
  const record = createConfiguredSecurityRecorder({ SECURITY_AUDIT_DIR: join(root, 'SECRET'), SECURITY_AUDIT_MAX_BYTES: '1' },
    { stderr: line => { lines.push(line); } });
  await record({ ...base, body: { cookie: 'SECRET' } } as SecurityEvent);
  assert.equal(JSON.parse(lines[0]).code, 'audit_sink_failed');
  assert.equal(JSON.parse(lines[1]).requestId, requestId);
  assert.doesNotMatch(lines.join(''), /SECRET|cookie|body/);
});

test('recorder reads each input primitive once so changing getters cannot bypass allowlisting', async () => {
  const lines: string[] = [];
  const event = { ...base } as SecurityEvent;
  const fields = { event: 'purge', action: 'raw_data_purge', outcome: 'success', actorId: 42, factionId: 55523 };
  for (const [key, value] of Object.entries(fields)) {
    let reads = 0;
    Object.defineProperty(event, key, { get: () => ++reads === 1 ? value : 'SECRET_AFTER_VALIDATION' });
  }
  let scopeReads = 0;
  const scope = { get type() { return ++scopeReads === 1 ? 'faction' : 'SECRET_AFTER_VALIDATION'; }, attacks: 3 };
  Object.defineProperty(event, 'scope', { value: scope });
  await createSecurityEventRecorder({ sink: async line => { lines.push(line); }, stderr: line => { lines.push(line); } })(event);
  assert.equal(JSON.parse(lines[0]).event, 'purge');
  assert.equal(JSON.parse(lines[0]).actorId, 42);
  assert.equal(JSON.parse(lines[0]).scope.type, 'faction');
  assert.doesNotMatch(lines.join(''), /SECRET/);
});

test('object event names cannot coerce through enum lookup and serialize secret metadata', async () => {
  const lines: string[] = [];
  const record = createSecurityEventRecorder({ sink: async line => { lines.push(line); }, stderr: line => { lines.push(line); } });
  await record({ ...base, event: { toString: () => 'purge', token: 'SECRET_TOKEN' } } as unknown as SecurityEvent);
  assert.equal(JSON.parse(lines[0]).code, 'invalid_event');
  assert.doesNotMatch(lines.join(''), /SECRET|token/);
});

test('fixed auth access action supports body-free middleware denial and failure records', async () => {
  const lines: string[] = [];
  const record = createSecurityEventRecorder({ sink: async line => { lines.push(line); }, stderr: line => { lines.push(line); } });
  for (const outcome of ['denied', 'failure'] as const) {
    await record({ event: 'auth', action: 'access', outcome, requestId,
      path: '/SECRET_PATH', cookie: 'SECRET_COOKIE', body: 'SECRET_BODY' } as unknown as SecurityEvent);
  }
  assert.deepEqual(lines.map(line => {
    const event = JSON.parse(line);
    return [event.event, event.action, event.outcome, event.requestId];
  }), [['auth', 'access', 'denied', requestId], ['auth', 'access', 'failure', requestId]]);
  assert.doesNotMatch(lines.join(''), /SECRET|cookie|path|body/);
});

test('permission change boundary action does not invent grant/revoke intent from unread bodies', async () => {
  const lines: string[] = [];
  const record = createSecurityEventRecorder({ sink: async line => { lines.push(line); }, stderr: line => { lines.push(line); } });
  await record({ event: 'permission', action: 'guide_edit_change', outcome: 'denied', requestId,
    scope: { type: 'family' }, body: { targetActorId: 999, allow: true, cookie: 'SECRET' } } as unknown as SecurityEvent);
  const result = JSON.parse(lines[0]);
  assert.equal(result.action, 'guide_edit_change');
  assert.equal(result.outcome, 'denied');
  assert.equal(result.requestId, requestId);
  assert.deepEqual(result.scope, { type: 'family' });
  assert.doesNotMatch(lines.join(''), /SECRET|targetActorId|body|cookie/);
});
