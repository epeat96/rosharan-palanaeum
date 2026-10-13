import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

test('Docker excludes synthetic secrets and local artifacts before COPY', { skip: process.env.DEPLOYMENT_RUN_DOCKER_TESTS !== '1', timeout: 60000 }, () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'deployment-context-'));
  const image = `deployment-context-validation:${process.pid}`;
  try {
    copyFileSync('.dockerignore', resolve(dir, '.dockerignore'));
    for (const name of ['.env', '.env.production', '.npmrc', 'nested/.npmrc', 'nested/.env', 'nested/.env.local', 'nested/tls.key', 'nested/auth.htpasswd', '.git/config', 'node_modules/cache', 'backups/example.dump']) {
      mkdirSync(resolve(dir, name, '..'), { recursive: true });
      writeFileSync(resolve(dir, name), 'SYNTHETIC_SECRET_MUST_BE_EXCLUDED');
    }
    writeFileSync(resolve(dir, 'keep.txt'), 'expected build artifact');
    writeFileSync(resolve(dir, 'Dockerfile'), 'FROM busybox:latest\nCOPY . /context\nRUN test -f /context/keep.txt && test ! -e /context/.env && test ! -e /context/.npmrc && test ! -e /context/nested/.npmrc && test ! -e /context/.env.production && test ! -e /context/nested/.env && test ! -e /context/nested/.env.local && test ! -e /context/nested/tls.key && test ! -e /context/nested/auth.htpasswd && test ! -e /context/.git && test ! -e /context/node_modules && test ! -e /context/backups\n');
    const limiter = '/tmp/rosharan-orca-wave1/run-check.py';
    const command = existsSync(limiter) ? 'python3' : 'docker';
    const args = existsSync(limiter) ? [limiter, '--cwd', dir, '--', 'docker', 'build', '-t', image, '.'] : ['build', '-t', image, dir];
    const result = spawnSync(command, args, { encoding: 'utf8', timeout: 55000 });
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  } finally {
    spawnSync('docker', ['image', 'rm', image], { encoding: 'utf8' });
    rmSync(dir, { recursive: true, force: true });
  }
});
