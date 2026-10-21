import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { runSecurityAlertTest } from '../../scripts/security-alert-test';

test('default CLI dry-run ignores destination environment and exercises real adapter through mock transport', async () => {
  const output: string[] = [];
  let networkCalls = 0;
  const status = await runSecurityAlertTest([], { SECURITY_ALERT_WEBHOOK_URL: 'https://operator.invalid/SECRET' }, {
    write: line => { output.push(line); }, fetch: async () => { networkCalls++; throw Error('must never reach recipient'); },
  });
  assert.equal(status, 0);
  assert.equal(networkCalls, 0);
  assert.equal(output.length, 1);
  const result = JSON.parse(output[0]);
  assert.equal(result.mode, 'dry-run');
  assert.equal(result.delivered, false);
  assert.equal(result.payload.synthetic, true);
  assert.equal(result.payload.reason, 'synthetic_test');
  assert.equal(result.payload.source.event, 'auth');
  assert.equal(result.payload.source.actorId, undefined);
  assert.doesNotMatch(output.join(''), /SECRET|operator.invalid/);
});

test('explicit send uses configured actual adapter with synthetic marker and safe success diagnostic', async () => {
  const output: string[] = [];
  const delivered: any[] = [];
  const status = await runSecurityAlertTest(['--send'], { SECURITY_ALERT_WEBHOOK_URL: 'https://operator.invalid/SECRET' }, {
    write: line => { output.push(line); }, fetch: async (url, init) => {
      assert.equal(String(url), 'https://operator.invalid/SECRET');
      assert.equal(init?.redirect, 'error');
      delivered.push(JSON.parse(String(init?.body)));
      return new Response(null, { status: 204 });
    },
  });
  assert.equal(status, 0);
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].synthetic, true);
  assert.deepEqual(JSON.parse(output[0]), { mode: 'send', synthetic: true, delivered: true });
  assert.doesNotMatch(output.join(''), /SECRET|operator.invalid/);
});

test('CLI reports delivery/config/argument failures with nonzero exit and no secrets', async () => {
  for (const [args, env] of [[['--send'], {}], [['--send'], { SECURITY_ALERT_WEBHOOK_URL: 'https://operator.invalid/SECRET' }],
    [['--unknown-SECRET'], {}]] as const) {
    const output: string[] = [];
    const status = await runSecurityAlertTest([...args], env, { write: line => { output.push(line); }, fetch: async () => { throw Error('SECRET'); } });
    assert.equal(status, 1);
    assert.doesNotMatch(output.join(''), /SECRET|operator.invalid/);
  }
});

test('standalone CLI defaults to recipient-free dry-run even with invalid configured URL', () => {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/security-alert-test.ts'], { encoding: 'utf8',
    env: { ...process.env, SECURITY_ALERT_WEBHOOK_URL: 'SECRET_BAD_URL' } });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).payload.synthetic, true);
  assert.doesNotMatch(result.stdout + result.stderr, /SECRET/);
});
