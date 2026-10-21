import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { spawnSync,execFileSync } from 'node:child_process';
import { createHash,randomBytes } from 'node:crypto';

test('release Trivy command opens a Linux runner-owned cache before reading an image', {skip:process.env.SECRET_SCAN_DOCKER!=='1',timeout:180000},()=>{
 const dir=mkdtempSync(resolve(tmpdir(),'build-trust-trivy-permissions-'));
 const volume=`build-trust-trivy-${randomBytes(12).toString('hex')}`;
 const docker=execFileSync('which',['docker'],{encoding:'utf8'}).trim();
 const run=args=>spawnSync(docker,args,{encoding:'utf8',timeout:60000});
 try {
  const cwd=resolve(dir,'source');mkdirSync(cwd);
  for(const args of [['init','--quiet'],['config','user.email','synthetic@example.invalid'],['config','user.name','Synthetic'],['commit','--allow-empty','--quiet','-m','synthetic']])assert.equal(spawnSync('git',args,{cwd}).status,0);
  // Feed the real provenance reader a synthetic, correctly hashed OCI graph.
  // Only buildx is replaced; no application build or real image scan is needed.
  const oci=resolve(dir,'oci');mkdirSync(resolve(oci,'blobs/sha256'),{recursive:true});
  const blob=value=>{const data=JSON.stringify(value);const hash=createHash('sha256').update(data).digest('hex');writeFileSync(resolve(oci,'blobs/sha256',hash),data);return {digest:`sha256:${hash}`,size:Buffer.byteLength(data),mediaType:'application/vnd.oci.image.manifest.v1+json'};};
  const image=blob({schemaVersion:2,layers:[]});
  const statement=blob({_type:'https://in-toto.io/Statement/v0.1',subject:[{name:'synthetic',digest:{sha256:image.digest.slice(7)}}],predicateType:'https://slsa.dev/provenance/v0.2',predicate:{builder:{id:'synthetic'}}});
  const attestation=blob({schemaVersion:2,layers:[{...statement,mediaType:'application/vnd.in-toto+json'}]});
  const index=blob({schemaVersion:2,manifests:[image,attestation]});
  writeFileSync(resolve(oci,'index.json'),JSON.stringify({schemaVersion:2,manifests:[{...index,mediaType:'application/vnd.oci.image.index.v1+json'}]}));
  const archive=resolve(dir,'synthetic.tar');execFileSync('tar',['-cf',archive,'index.json','blobs'],{cwd:oci});
  const captured=resolve(dir,'arguments.json');
  writeFileSync(resolve(dir,'docker'),`#!${process.execPath}\nconst fs=require('node:fs');const args=process.argv.slice(2);if(args[0]==='buildx'){fs.copyFileSync(${JSON.stringify(archive)},args[args.indexOf('--output')+1].split('dest=')[1]);fs.writeFileSync(args[args.indexOf('--metadata-file')+1],JSON.stringify({'containerimage.digest':${JSON.stringify(index.digest)}}));}else{fs.writeFileSync(${JSON.stringify(captured)},JSON.stringify(args));process.exit(1);}\n`,{mode:0o700});
  const capture=spawnSync(process.execPath,[resolve('scripts/release-image.mjs')],{cwd,encoding:'utf8',env:{...process.env,RELEASE_TARGET:'runtime',PATH:`${dir}:${process.env.PATH}`}});
  assert.equal(capture.status,1);
  const args=JSON.parse(readFileSync(captured,'utf8'));
  const pinned=JSON.parse(readFileSync('.github/build-inputs.json','utf8')).trivy;
  assert.equal(run(['volume','create',volume]).status,0);
  assert.equal(run(['run','--rm','--network','none','--cap-drop','ALL','--cap-add','CHOWN','--read-only','-v',`${volume}:/fixture`,'--entrypoint','sh',pinned,'-c','set -eu; mkdir /fixture/cache /fixture/reports /fixture/image; chown -R 1001:1001 /fixture/cache /fixture/reports']).status,0,'synthetic Linux cache initialization failed');
  for(let i=0;i<args.length;i++) {
   if(args[i]==='--user' && args[i+1]===`${process.getuid()}:${process.getgid()}`)args[i+1]='1001:1001';
   if(args[i]==='-v') {
    const mount=args[i+1];
    const destination=mount.slice(mount.indexOf(':')+1);
    const subpath=destination==='/reports'?'reports':destination==='/image:ro'?'image':'cache';
    args[i]='--mount';args[i+1]=`type=volume,src=${volume},dst=${destination.replace(/:ro$/,'')},volume-subpath=${subpath}${destination.endsWith(':ro')?',readonly':''}`;
   }
   // Exercise Trivy's actual local cache initialization without a DB download
   // or image inventory; after initialization the controlled missing input fails.
   if(args[i]==='--scanners')args[i+1]='secret';
   if(args[i]==='--input')args[i+1]='/missing-synthetic-image';
  }
  args.splice(1,0,'--network','none');
  const probe=run(args);
  assert.equal(probe.status,1,'controlled missing input must fail closed');
  assert.ok(!probe.stderr.includes('permission denied'),'Trivy must access the runner-owned cache (raw diagnostics suppressed)');
  assert.ok(probe.stderr.includes('no such file or directory'),'Trivy must reach the controlled missing input after opening its cache (raw diagnostics suppressed)');
  const cache=run(['run','--rm','--user','1001:1001','--network','none','--cap-drop','ALL','--read-only','-v',`${volume}:/fixture:ro`,'--entrypoint','sh',pinned,'-c','test -f /fixture/cache/fanal/fanal.db']);
  assert.equal(cache.status,0,'Trivy must have created its real scan-cache database');
 } finally {
  const cleanup=run(['volume','rm','--force',volume]);
  rmSync(dir,{recursive:true,force:true});
  assert.equal(cleanup.status,0,'synthetic Linux cache volume cleanup failed');
 }
});
