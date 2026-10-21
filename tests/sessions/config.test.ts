import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { sessionEncryptionKeys } from '../../scripts/deployment-config.mjs';
test('production encryption key is explicit, independent, canonical and non-placeholder', () => {
  for (const value of [undefined, 'bad', 'x'.repeat(32), Buffer.alloc(32).toString('base64')]) {
    assert.throws(() => sessionEncryptionKeys({ SESSION_ENCRYPTION_KEY: value }, true), /SESSION_ENCRYPTION/);
  }
  const value = randomBytes(32).toString('base64');
  assert.throws(() => sessionEncryptionKeys({ JWT_SECRET: value, SESSION_ENCRYPTION_KEY: value }, true), /independent/);
  const keys = sessionEncryptionKeys({ SESSION_ENCRYPTION_KEY: value, SESSION_ENCRYPTION_PREVIOUS_KEYS: randomBytes(32).toString('base64') }, true);
  assert.equal(keys.length, 2); assert.equal(keys[0].length, 32);
});
