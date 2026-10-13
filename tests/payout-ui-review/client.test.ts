import test from 'node:test';
import assert from 'node:assert/strict';
import { PayoutMutationError, submitPayoutMutation } from '../../src/lib/payout-client';

test('revision conflicts require an authoritative reload while retryable server rejection does not', async () => {
  for (const [status, requiresReload] of [[409, true], [503, false]] as const) {
    await assert.rejects(submitPayoutMutation(async () => Response.json({ error: 'Rejected' }, { status }), {}), error => {
      assert.ok(error instanceof PayoutMutationError);
      assert.equal(error.requiresReload, requiresReload);
      return true;
    });
  }
});

test('an unverifiable successful payout response requires reload before enabling external payments', async () => {
  await assert.rejects(submitPayoutMutation(async () => Response.json({ ok: true }), {}), error => {
    assert.ok(error instanceof PayoutMutationError);
    assert.equal(error.requiresReload, true);
    return true;
  });
});
