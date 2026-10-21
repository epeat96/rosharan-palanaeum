import { spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { readProvenance } from './release-provenance.mjs';
const source=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(execFileSync('git',['status','--porcelain','--untracked-files=normal'],{encoding:'utf8'}).trim())throw new Error('Release image source must be committed and clean');
const target=process.env.RELEASE_TARGET;
if(!['runtime','migration'].includes(target)) throw new Error('RELEASE_TARGET must be runtime or migration');
const inputs=JSON.parse(readFileSync(new URL('../.github/build-inputs.json',import.meta.url),'utf8'));
const dir=resolve('release-evidence',target); mkdirSync(dir,{recursive:true});
const run=(args)=>{const r=spawnSync('docker',args,{stdio:'inherit'});if(r.status!==0)throw new Error('Release image build/scanner command failed');};
run(['buildx','build','--platform','linux/amd64','--target',target,'--tag',`palanaeum:${target}`,'--provenance=mode=max','--output',`type=oci,dest=${dir}/image.tar`,'--metadata-file',`${dir}/build-metadata.json`,'.']);
const hash=createHash('sha256');for await(const chunk of createReadStream(`${dir}/image.tar`))hash.update(chunk);
const metadata=JSON.parse(readFileSync(`${dir}/build-metadata.json`,'utf8'));
if(!/^sha256:[a-f0-9]{64}$/.test(metadata['containerimage.digest']))throw new Error('Missing release image identity');
writeFileSync(`${dir}/provenance.json`,JSON.stringify(readProvenance(`${dir}/image.tar`,metadata['containerimage.digest']),null,2)+'\n');
writeFileSync(`${dir}/identity.json`,JSON.stringify({target,platform:'linux/amd64',source,imageDigest:metadata['containerimage.digest'],archiveSha256:hash.digest('hex'),inputs},null,2)+'\n');
// Trivy consumes an OCI layout directory (OCI archives are retained unchanged).
const layout=resolve('release-evidence',`.oci-${target}`);mkdirSync(layout,{recursive:true});
const cache=resolve('release-evidence','.trivy-cache');mkdirSync(cache,{recursive:true});
try {
 execFileSync('tar',['-xf',`${dir}/image.tar`,'-C',layout]);
 // The runner owns reports/cache; cap-drop ALL gives root no DAC override.
 // Keep the writable cache outside root's private home for the runner UID.
 const scan=(format,output)=>run(['run','--rm','--user',`${process.getuid()}:${process.getgid()}`,'--cap-drop','ALL','--security-opt','no-new-privileges:true','-v',`${dir}:/reports`,'-v',`${layout}:/image:ro`,'-v',`${cache}:/cache`,inputs.trivy,'image','--cache-dir','/cache','--input','/image','--scanners','vuln','--format',format,'--output',`/reports/${output}`,'--quiet']);
 scan('cyclonedx','sbom.cdx.json');
 scan('json','vulnerabilities.json');
 const result=spawnSync(process.execPath,['scripts/release-policy.mjs',`${dir}/vulnerabilities.json`,'.github/image-security-exceptions.json',target,`${dir}/policy.json`],{stdio:'inherit'});
 process.exitCode=result.status??1;
} finally {rmSync(layout,{recursive:true,force:true});}
