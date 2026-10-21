import assert from 'node:assert/strict';
import test from 'node:test';
import { createCspReportHandler } from '../../src/lib/csp-report';
const request = (body: unknown, type = 'application/csp-report') => new Request('https://fixture.test/api/csp-report', {
  method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(body),
});
const hostile = { 'document-uri': 'https://user:password@fixture.test/private?key=secret#token',
  'blocked-uri': 'https://secret.evil.test/path?key=secret', 'script-sample': 'secret-token',
  'original-policy': 'secret-policy', 'source-file': 'https://fixture.test/secret',
  'effective-directive': 'script-src-elem', disposition: 'enforce', 'status-code': 200 };

test('legacy and Reporting API payloads log only bounded allowlisted categories', async () => {
  const events: unknown[] = []; const handler = createCspReportHandler({ log: event => events.push(event) });
  assert.equal((await handler(request({ 'csp-report': hostile }))).status, 204);
  assert.equal((await handler(request([{ type: 'csp-violation', body: {
    effectiveDirective: 'script-src-elem', blockedURL: 'inline', disposition: 'report', statusCode: 200,
    documentURL: hostile['document-uri'], sample: 'secret',
  } }], 'application/reports+json'))).status, 204);
  assert.deepEqual(events, [
    { event: 'csp_violation', directive: 'script-src-elem', blocked: 'external', disposition: 'enforce' },
    { event: 'csp_violation', directive: 'script-src-elem', blocked: 'inline', disposition: 'report' },
  ]);
  assert.doesNotMatch(JSON.stringify(events), /secret|password|fixture|200|policy/);
});

test('untrusted report fields cannot become arbitrary logs and unknown envelopes fail safely', async () => {
  const events: unknown[] = []; const handler = createCspReportHandler({ log: event => events.push(event) });
  assert.equal((await handler(request({ 'csp-report': { ...hostile, 'effective-directive': 'secret\nlog', disposition: 'secret' } }))).status, 400);
  for (const body of [null, {}, [], [1], { 'csp-report': 'secret' }]) assert.equal((await handler(request(body))).status, 400);
  assert.deepEqual(events, []);
});

test('public report endpoint bounds honest, chunked, malformed, slow and abusive reports', async () => {
  const events: unknown[] = []; const handler = createCspReportHandler({ log: event => events.push(event), timeoutMs: 20 });
  assert.equal((await handler(request({ 'csp-report': { ...hostile, sample: 'a'.repeat(17000) } }))).status, 413);
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(17000)); controller.close(); } });
  assert.equal((await handler(new Request('https://fixture.test', { method: 'POST', headers: { 'Content-Type': 'application/csp-report' }, body: stream, duplex: 'half' } as RequestInit))).status, 413);
  assert.equal((await handler(new Request('https://fixture.test', { method: 'POST', headers: { 'Content-Type': 'application/csp-report' }, body: '{secret' }))).status, 400);
  assert.equal((await handler(new Request('https://fixture.test', { method: 'POST', headers: { 'Content-Type': 'application/csp-report' }, body: new ReadableStream(), duplex: 'half' } as RequestInit))).status, 408);
  assert.equal((await handler(request({}, 'text/plain'))).status, 415);
  const limited = createCspReportHandler({ log: event => events.push(event), maxReportsPerMinute: 2 });
  assert.equal((await limited(request({ 'csp-report': hostile }))).status, 204);
  assert.equal((await limited(request({ 'csp-report': hostile }))).status, 204);
  const denied = await limited(request({ 'csp-report': hostile })); assert.equal(denied.status, 429); assert.equal(denied.headers.get('Retry-After'), '60');
});

test('bounds report batches, handles cancellation and never depends on the telemetry sink', async () => {
  const events: unknown[] = []; const handler = createCspReportHandler({ log: event => events.push(event) });
  const report = { type: 'csp-violation', body: { effectiveDirective: 'script-src-elem', blockedURL: 'inline', disposition: 'enforce' } };
  assert.equal((await handler(request(Array.from({ length: 11 }, () => report), 'application/reports+json'))).status, 400);
  assert.deepEqual(events, []);
  assert.equal((await handler(request(Array.from({ length: 10 }, () => report), 'application/reports+json'))).status, 204);
  assert.equal(events.length, 10);
  const controller = new AbortController(); controller.abort();
  const cancelled = new Request('https://fixture.test', { method: 'POST', headers: { 'Content-Type': 'application/csp-report' }, body: '{}', signal: controller.signal });
  assert.equal((await handler(cancelled)).status, 499);
  const unavailable = createCspReportHandler({ log: () => { throw new Error('secret sink detail'); } });
  assert.equal((await unavailable(request({ 'csp-report': hostile }))).status, 204);
});
