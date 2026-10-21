import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const inputs=JSON.parse(readFileSync(new URL('../.github/build-inputs.json',import.meta.url),'utf8'));
// A bare clone reads committed objects only: never mount a developer checkout,
// untracked credentials, shared worktree .git directories, or a Docker socket.
export function scanSecrets(source, output) {
 const dir=mkdtempSync(resolve(tmpdir(),'palanaeum-secret-scan-'));
 try {
  const repo=resolve(dir,'repository.git'); const reports=resolve(dir,'reports'); mkdirSync(reports);
  const clone=spawnSync('git',['clone','--bare','--single-branch','--no-local','--quiet','--',resolve(source),repo],{stdio:'pipe',timeout:60000});
  if(clone.status!==0) throw new Error('Secret scan could not create committed-object fixture');
  // With capabilities dropped, root cannot write Linux runner-owned mounts.
  // Use the fixture owner's identity for both Git objects and the report directory.
  const scan=spawnSync('docker',['run','--rm','--user',`${process.getuid()}:${process.getgid()}`,'--network','none','--cap-drop','ALL','--security-opt','no-new-privileges:true','--read-only','--tmpfs','/tmp:rw,noexec,nosuid,size=32m','-v',`${repo}:/repo:ro`,'-v',`${reports}:/reports`,inputs.gitleaks,'git','/repo','--log-opts=HEAD','--ignore-gitleaks-allow','--redact=100','--exit-code=10','--no-banner','--report-format','json','--report-path','/reports/secrets.json'],{stdio:'pipe',timeout:120000});
  if (![0,10].includes(scan.status)) throw new Error('Secret scanner execution failed');
  const findings=JSON.parse(readFileSync(resolve(reports,'secrets.json'),'utf8'));
  if(!Array.isArray(findings) || (scan.status===0)!==(findings.length===0)) throw new Error('Invalid secret scan output');
  // Retain only safe identity fields. No match, secret, source line, author,
  // email, commit message or scanner diagnostic can enter reports/logs.
  const baseline=JSON.parse(readFileSync(new URL('../.github/secret-scan-baseline.json',import.meta.url),'utf8'));
  if(!Array.isArray(baseline) || baseline.some(b=>!/^([a-f0-9]{40})$/.test(b.commit) || !b.reason?.trim() || !b.file || !b.rule || !Number.isInteger(b.line)))throw new Error('Invalid reviewed synthetic baseline');
  const safe=findings.map(f=>({rule:f.RuleID,file:f.File,line:f.StartLine,commit:f.Commit})).map(f=>({...f,reviewedSynthetic:baseline.some(b=>b.rule===f.rule && b.file===f.file && b.line===f.line && b.commit===f.commit)}));
  mkdirSync(resolve(output,'..'),{recursive:true}); writeFileSync(output,JSON.stringify(safe,null,2)+'\n');
  const count=safe.filter(f=>!f.reviewedSynthetic).length;
  return {passed:count===0,count};
 } finally {rmSync(dir,{recursive:true,force:true});}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
 try {
  const result=scanSecrets(process.argv[2]??'.',resolve(process.argv[3]??'release-evidence/secrets.json'));
  console.log(`Secret scan: ${result.passed?'passed':'blocked'} (${result.count} findings; values redacted)`);
  if(!result.passed) process.exitCode=1;
 } catch {console.error('Secret scan failed (diagnostics suppressed to protect credentials)');process.exitCode=1;}
}
