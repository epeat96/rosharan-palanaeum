import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
test('production worker emits an independent runnable Node bundle without tsx',()=>{
  assert.equal(existsSync('scripts/build-import-worker.mjs'),true,'worker build entrypoint required');
  const build=spawnSync(process.execPath,['scripts/build-import-worker.mjs','dist/import-worker-build-test'],{encoding:'utf8'});
  assert.equal(build.status,0,build.stderr+build.stdout);
  assert.equal(existsSync('dist/import-worker-build-test/runner.mjs'),true);
  const check=spawnSync(process.execPath,['--check','dist/import-worker-build-test/runner.mjs'],{encoding:'utf8'});
  assert.equal(check.status,0,check.stderr);
  const health=spawnSync(process.execPath,['dist/import-worker-build-test/runner.mjs','--healthcheck'],{encoding:'utf8',env:{...process.env,NODE_ENV:'development',IMPORT_WORKER_HEALTH_FILE:'/tmp/no-import-worker-fixture-health'}});
  assert.equal(health.status,1,'missing heartbeat must fail health, without importing application config');
});
