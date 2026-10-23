import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, copyFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
const variants = ['.env', '.envBU', '.env.backup', '.env.local', '.env.production', '.env.example.backup','backup.sql'];
test('Git excludes every synthetic environment backup depth while examples remain trackable', () => {
 const cwd=mkdtempSync(resolve(tmpdir(),'build-trust-git-'));
 try {
  copyFileSync('.gitignore',resolve(cwd,'.gitignore'));
  assert.equal(spawnSync('git',['init','--quiet'],{cwd}).status,0);
  for (const prefix of ['', 'nested/', 'nested/deeper/']) {
   for (const variant of [...variants,'.env.example']) {
    const name=prefix+variant; mkdirSync(dirname(resolve(cwd,name)),{recursive:true}); writeFileSync(resolve(cwd,name),'synthetic only');
    const result=spawnSync('git',['check-ignore','--quiet',name],{cwd});
    assert.equal(result.status, variant === '.env.example' ? 1 : 0,name);
   }
  }
 } finally {rmSync(cwd,{recursive:true,force:true});}
});
