import test from 'node:test';
import assert from 'node:assert/strict';
import { PayoutMutationError, submitPayoutMutation } from '../../src/lib/payout-client';

const plan = { budget: 10, remainder: 0, distribution: [] };
const unknown = (error: unknown) => {
  assert.ok(error instanceof PayoutMutationError);
  assert.equal(error.requiresReload, true);
  assert.match(error.message, /could not be verified|unknown/i);
  assert.doesNotMatch(error.message, /not saved|not persisted|Retry or|secret-key|SELECT/);
  return true;
};

for (const status of [408, 499, 500, 502, 503, 504, 599]) test(`HTTP ${status} locks mutation retries even with a purported success or unsafe error body`, async () => {
  for (const result of [{ ok: true, payout: plan }, { error: 'SELECT secret-key; not saved, Retry or reload' }]) {
    await assert.rejects(submitPayoutMutation(async () => Response.json(result, { status }), {}), unknown);
  }
});

for (const cause of [new TypeError('Network lost secret-key'), new DOMException('Aborted', 'AbortError')]) test(`${cause.name} requires reload and retains the original cause without displaying it`, async () => {
  let sends = 0;
  await assert.rejects(submitPayoutMutation(async () => { sends++; throw cause; }, {}), error => {
    unknown(error);
    assert.equal((error as Error).cause, cause);
    return true;
  });
  assert.equal(sends, 1, 'an ambiguous money mutation is never retried automatically');
});

test('a lost response body preserves its cause and requires reload', async () => {
  const cause = new TypeError('Body connection lost');
  const response = new Response(new ReadableStream({ start(controller) { controller.error(cause); } }));
  await assert.rejects(submitPayoutMutation(async () => response, {}), error => {
    unknown(error); assert.equal((error as Error).cause, cause); return true;
  });
});

for (const body of ['<html>proxy</html>', '{}', '{"ok":true,"payout":{"budget":"10","distribution":[]}}']) test(`unverifiable 2xx (${body}) requires reload`, async () => {
  await assert.rejects(submitPayoutMutation(async () => new Response(body), {}), unknown);
});

for (const status of [400, 401, 403, 404, 422, 429]) test(`known HTTP ${status} refusal preserves normal refusal handling`, async () => {
  await assert.rejects(submitPayoutMutation(async () => Response.json({ error: 'Known refusal' }, { status }), {}), error => {
    assert.ok(error instanceof PayoutMutationError);
    assert.equal(error.requiresReload, false); assert.equal(error.message, 'Known refusal'); return true;
  });
});
