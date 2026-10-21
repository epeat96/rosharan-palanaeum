import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createSessionService, type SessionRecord, type SessionRepository } from '../../src/lib/session-service';
import { createCredentialCipher } from '../../src/lib/session-credentials';
import { createSecurityEventRecorder } from '../../src/lib/security-events';
const actor = { id: 123, factionId: 55523, name: 'private-name', position: 'Leader' };
test('refresh reservation rejection audits trusted identity and preserves fail-closed exception', async () => {
  let row: SessionRecord; let validations = 0; const lines: string[] = [];
  const failure = new Error('private-database-credential');
  const repository: SessionRepository = {
    async insert(value) { row = value; }, async get() { return row; },
    async beginRefresh() { throw failure; },
    async updateLive() { assert.fail('No cached authority fallback'); }, async revoke() {},
  };
  const service = createSessionService({ repository, cipher: createCredentialCipher([randomBytes(32)]),
    validate: async () => { validations++; return actor; }, record: createSecurityEventRecorder({ stderr: line => lines.push(line) }) });
  const session = await service.create(actor, 'private-key'); const requestId = randomUUID();
  await assert.rejects(service.resolve(session.id, session.tokenId, true, requestId), error => error === failure);
  assert.equal(validations, 0);
  const events = lines.map(line => JSON.parse(line));
  assert.equal(events.length, 1);
  assert.deepEqual({ ...events[0], timestamp: undefined }, { version: 1, timestamp: undefined, event: 'auth', action: 'refresh', outcome: 'failure', actorId: 123, factionId: 55523, requestId, scope: { type: 'session' } });
  assert.doesNotMatch(lines.join(''), /private-|tokenHash|credential/);
});
