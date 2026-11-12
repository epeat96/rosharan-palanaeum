import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

test('Docker excludes synthetic secrets and local artifacts before COPY', { skip: process.env.DEPLOYMENT_RUN_DOCKER_TESTS !== '1', timeout: 60000 }, () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'deployment-context-'));
  try {
    copyFileSync('.dockerignore', resolve(dir, '.dockerignore'));
    const excluded = ['.env', '.envBU', '.env.backup', '.env.local', '.env.example.backup', '.env.production', '.npmrc', 'nested/.npmrc', 'nested/.env', 'nested/.envBU', 'nested/.env.backup', 'nested/deeper/.env.local', 'nested/tls.key', 'nested/auth.htpasswd', '.git/config', 'node_modules/cache', 'backups/example.dump', 'release-evidence/runtime/image.tar', 'release-evidence/runtime/vulnerabilities.json'];
    for (const name of excluded) {
      mkdirSync(resolve(dir, name, '..'), { recursive: true });
      writeFileSync(resolve(dir, name), 'SYNTHETIC_SECRET_MUST_BE_EXCLUDED');
    }
    for (const name of ['keep.txt', '.env.example', 'nested/.env.example']) {
      mkdirSync(resolve(dir, name, '..'), {recursive: true});
      writeFileSync(resolve(dir,name),'expected synthetic context artifact');
    }
    // Scratch COPY plus local exporter validates Docker's real ignore matcher
    // without fetching/executing an unrelated mutable fixture image.
    writeFileSync(resolve(dir, 'Dockerfile'), 'FROM scratch\nCOPY . /context\n');
    const output = resolve(dir, '..', `context-export-${process.pid}`);
    try {
      const result = spawnSync('docker', ['buildx','build','--output',`type=local,dest=${output}`,dir], {encoding:'utf8',timeout:55000});
      assert.equal(result.status,0,`${result.stdout}\n${result.stderr}`);
      for (const name of excluded) assert.equal(existsSync(resolve(output,'context',name)),false,name);
      for (const name of ['keep.txt','.env.example','nested/.env.example']) assert.equal(existsSync(resolve(output,'context',name)),true,name);
    } finally {rmSync(output,{recursive:true,force:true});}
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
