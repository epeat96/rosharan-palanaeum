import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,readFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
test('generator creates independent 32-byte session encryption material without logging it',()=>{
 const cwd=mkdtempSync(resolve(tmpdir(),'build-trust-env-'));
 try {
  const run=spawnSync(process.execPath,[resolve('scripts/generate-env.mjs')],{cwd,encoding:'utf8'});
  assert.equal(run.status,0);
  const text=readFileSync(resolve(cwd,'.env'),'utf8');
  const key=text.match(/^SESSION_ENCRYPTION_KEY=(.+)$/m)?.[1];
  assert.ok(key,'missing independent encryption key');
  assert.equal(Buffer.from(key,'base64').length,32);
  assert.equal(Buffer.from(key,'base64').toString('base64'),key);
  assert.notEqual(key,text.match(/^JWT_SECRET=(.+)$/m)?.[1]);
  assert.ok(!run.stdout.includes(key)); assert.ok(!run.stderr.includes(key));
 } finally {rmSync(cwd,{recursive:true,force:true});}
});
