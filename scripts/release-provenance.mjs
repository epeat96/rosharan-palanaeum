import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
export function readProvenance(archive) {
 const json=path=>JSON.parse(execFileSync('tar',['-xOf',archive,path],{encoding:'utf8',maxBuffer:16*1024*1024}));
 const blob=descriptor=>{
  if(!/^sha256:[a-f0-9]{64}$/.test(descriptor?.digest))throw new Error('Invalid OCI provenance digest');
  const text=execFileSync('tar',['-xOf',archive,`blobs/sha256/${descriptor.digest.slice(7)}`],{maxBuffer:16*1024*1024});
  if(`sha256:${createHash('sha256').update(text).digest('hex')}`!==descriptor.digest)throw new Error('OCI provenance digest mismatch');
  return JSON.parse(text.toString());
 };
 const index=json('index.json');
 if(!Array.isArray(index.manifests))throw new Error('Invalid OCI provenance index');
 const manifests=index.manifests.map(d=>({digest:d.digest,value:blob(d)}));
 const provenance=[];
 for(const manifest of manifests)for(const layer of manifest.value.layers??[]) {
  if(layer.mediaType!=='application/vnd.in-toto+json')continue;
  const statement=blob(layer);
  if(!/^https:\/\/slsa.dev\/provenance\//.test(statement.predicateType??''))continue;
  if(!statement.subject?.some(s=>manifests.some(m=>s.digest?.sha256===m.digest.slice(7))))throw new Error('Provenance is not bound to image manifest');
  provenance.push(statement);
 }
 if(!provenance.length)throw new Error('Release image has no bound SLSA provenance');
 return provenance;
}
