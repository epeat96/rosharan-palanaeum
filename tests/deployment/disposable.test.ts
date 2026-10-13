import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('committed migrations and backup restore succeed on disposable Postgres', { skip: process.env.DEPLOYMENT_RUN_DOCKER_TESTS !== '1', timeout: 120000 }, () => {
  const result = spawnSync(process.execPath, ['scripts/deployment-validate.mjs'], { encoding: 'utf8', timeout: 110000 });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /PASS private pg_dump archive/);
});
