import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,writeFileSync,readFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
const enabled=process.env.SECRET_SCAN_DOCKER==='1';
test('pinned scanner catches newly introduced committed secrets with value-free reports', {skip:!enabled,timeout:180000},async()=>{
 const cwd=mkdtempSync(resolve(tmpdir(),'build-trust-secret-'));
 const git=(...args)=>{const r=spawnSync('git',args,{cwd,encoding:'utf8'});assert.equal(r.status,0);};
 try {
  const { scanSecrets }=await import('../../scripts/scan-secrets.mjs');
  git('init','--quiet');git('config','user.email','synthetic@example.invalid');git('config','user.name','Synthetic');
  writeFileSync(resolve(cwd,'safe.txt'),'safe');git('add','.');git('commit','--quiet','-m','clean');
  const output=resolve(cwd,'result.json');assert.deepEqual(scanSecrets(cwd,output),{passed:true,count:0});
  git('checkout','--quiet','-b','unrelated-fixture');
  writeFileSync(resolve(cwd,'unrelated.txt'),`github_token = "${'ghp_'+randomBytes(27).toString('hex').slice(0,36)}"\n`);
  git('add','unrelated.txt');git('commit','--quiet','-m','unrelated fixture');git('checkout','--quiet','-');
  assert.deepEqual(scanSecrets(cwd,output),{passed:true,count:0},'only the selected HEAD ancestry is a release input');
  const secret='ghp_'+randomBytes(27).toString('hex').slice(0,36);
  writeFileSync(resolve(cwd,'introduced.txt'),`github_token = "${secret}"\n`);git('add','introduced.txt');git('commit','--quiet','-m','synthetic regression');
  const result=scanSecrets(cwd,output);assert.equal(result.passed,false);assert.ok(result.count>0);
  assert.ok(!readFileSync(output,'utf8').includes(secret));
  git('rm','--quiet','introduced.txt');git('commit','--quiet','-m','remove synthetic regression');
  assert.equal(scanSecrets(cwd,output).passed,false,'removing secret does not erase committed exposure');
 }finally{rmSync(cwd,{recursive:true,force:true});}
});
test('scanner failures produce safe diagnostics and fail closed',()=>{
 const secret='synthetic-must-not-reach-output';
 const run=spawnSync(process.execPath,['scripts/scan-secrets.mjs',`/missing/${secret}`],{encoding:'utf8'});
 assert.equal(run.status,1);assert.ok(!run.stdout.includes(secret));assert.ok(!run.stderr.includes(secret));
});
test('scanner execution failure cannot be mistaken for a clean empty report',()=>{
 const cwd=mkdtempSync(resolve(tmpdir(),'build-trust-scanner-fault-'));
 try{
  for(const args of [['init','--quiet'],['config','user.email','synthetic@example.invalid'],['config','user.name','Synthetic']])assert.equal(spawnSync('git',args,{cwd}).status,0);
  writeFileSync(resolve(cwd,'safe.txt'),'safe');assert.equal(spawnSync('git',['add','safe.txt'],{cwd}).status,0);assert.equal(spawnSync('git',['commit','--quiet','-m','safe'],{cwd}).status,0);
  writeFileSync(resolve(cwd,'docker'),'#!/bin/sh\nfor arg in "$@"; do case "$arg" in *:/reports) report_dir=${arg%:/reports};; esac; done\nprintf "[]" > "$report_dir/secrets.json"\nexit 1\n',{mode:0o700});
  const run=spawnSync(process.execPath,['scripts/scan-secrets.mjs',cwd,resolve(cwd,'safe-report.json')],{encoding:'utf8',env:{...process.env,PATH:`${cwd}:${process.env.PATH}`}});
  assert.equal(run.status,1,'scanner error must fail even if it left an empty report');
  assert.match(run.stderr,/Secret scan failed/);
 }finally{rmSync(cwd,{recursive:true,force:true});}
});
