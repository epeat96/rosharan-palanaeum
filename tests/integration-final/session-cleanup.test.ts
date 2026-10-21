import test from 'node:test';
import assert from 'node:assert/strict';
import { createSecurityEventRecorder } from '../../src/lib/security-events';

test('scheduled revocation records only newly revoked primitive identities after persistence settles', async () => {
  const { runSessionExpiryCleanup } = await import('../../src/lib/session-cleanup');
  const lines: string[] = []; let release!: (value: any) => void;
  const persistence = new Promise<any>(resolve => { release = resolve; });
  const record = createSecurityEventRecorder({ stderr: line => lines.push(line) });
  const pending = runSessionExpiryCleanup({ purgeExpired: async () => persistence }, 12345, record);
  await new Promise(resolve => setImmediate(resolve)); assert.equal(lines.length, 0);
  release({ cleaned: 3, revoked: [{ actorId: 123, factionId: 55523 }, { actorId: 456, factionId: 53765 }] });
  assert.equal(await pending, 3);
  const events = lines.map(line => JSON.parse(line)); assert.equal(events.length, 2);
  for (const event of events) { assert.equal(event.action, 'revoke'); assert.equal(event.outcome, 'success'); assert.match(event.requestId, /^[a-f\d-]{36}$/); }
  assert.notEqual(events[0].requestId, events[1].requestId);
  assert.deepEqual(events.map(event => event.actorId), [123,456]);
});

test('failed scheduled persistence emits a generic failure and no invented successful revocation', async () => {
  const { runSessionExpiryCleanup } = await import('../../src/lib/session-cleanup');
  const lines: string[] = []; const error = new Error('private SQL credential');
  await assert.rejects(runSessionExpiryCleanup({ purgeExpired: async () => { throw error; } }, 12345,
    createSecurityEventRecorder({ stderr: line => lines.push(line) })), value => value === error);
  const events = lines.map(line => JSON.parse(line)); assert.equal(events.length, 1);
  assert.equal(events[0].outcome, 'failure'); assert.equal(events[0].action, 'revoke'); assert.equal(events[0].actorId, undefined);
  assert.doesNotMatch(lines.join(''), /private|SQL|credential/);
});
