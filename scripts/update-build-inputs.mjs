import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
export function verifiedDigest(value){if(typeof value!=='string' || !/^sha256:[a-f0-9]{64}$/.test(value))throw new Error('Registry returned no verified immutable digest');return value;}
export function verifiedActionCommit(value){if(typeof value!=='string' || !/^[a-f0-9]{40}$/.test(value))throw new Error('Upstream action tag returned no commit identity');return value;}
const get=async(url,options={})=>{const response=await fetch(url,{...options,signal:AbortSignal.timeout(30000)});if(!response.ok)throw new Error(`Upstream input verification failed (${response.status})`);return response;};
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 const files=['Dockerfile','compose.yml','compose.prod.yml','.github/build-inputs.json','scripts/deployment-validate.mjs','tests/db-transactions/disposable-postgres.ts',...readdirSync('.github/workflows').filter(f=>f.endsWith('.yml')).map(f=>`.github/workflows/${f}`)];
 const cache=new Map();const changes=[];
 for(const file of files){
  let text=readFileSync(file,'utf8');
  for(const match of [...text.matchAll(/([a-z0-9/.-]+):([a-z0-9.-]+)@(sha256:[a-f0-9]{64})/g)]){
   const [full,name,tag]=match;const ref=`${name}:${tag}`;
   if(!cache.has(ref)){
    const repo=name.includes('/')?name:`library/${name}`;
    const auth=await(await get(`https://auth.docker.io/token?service=registry.docker.io&scope=repository:${repo}:pull`)).json();
    const response=await get(`https://registry-1.docker.io/v2/${repo}/manifests/${tag}`,{headers:{Authorization:`Bearer ${auth.token}`,Accept:'application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json'}});
    cache.set(ref,verifiedDigest(response.headers.get('docker-content-digest')));
   }
   const next=`${ref}@${cache.get(ref)}`;if(next!==full){text=text.replaceAll(full,next);changes.push({file,from:full,to:next});}
  }
  for(const match of [...text.matchAll(/uses:\s*([\w-]+\/[\w-]+)@([a-f0-9]{40})\s+#\s*(v[\d.]+)/g)]){
   const [full,repo,old,tag]=match;const ref=`${repo}@${tag}`;
   if(!cache.has(ref)){
    const lines=execFileSync('git',['ls-remote',`https://github.com/${repo}.git`,`refs/tags/${tag}`,`refs/tags/${tag}^{}`],{encoding:'utf8',timeout:30000}).trim().split('\n');
    const line=lines.find(l=>l.endsWith('^{}'))??lines[0];cache.set(ref,verifiedActionCommit(line?.split(/\s/)[0]));
   }
   const next=full.replace(old,cache.get(ref));if(next!==full){text=text.replace(full,next);changes.push({file,from:`${repo}@${old}`,to:`${repo}@${cache.get(ref)}`});}
  }
  writeFileSync(file,text);
 }
 mkdirSync('release-evidence',{recursive:true});
 writeFileSync('release-evidence/build-input-update.patch',execFileSync('git',['diff','--',...files]));
 writeFileSync('release-evidence/build-input-update.json',JSON.stringify({source:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),verifiedAt:new Date().toISOString(),changes},null,2)+'\n');
 console.log(`Verified immutable build inputs; ${changes.length} updates proposed for review`);
}
