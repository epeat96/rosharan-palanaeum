import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
export function readProvenance(archive,expectedDigest) {
 const json=path=>JSON.parse(execFileSync('tar',['-xOf',archive,path],{encoding:'utf8',maxBuffer:16*1024*1024}));
 const blob=descriptor=>{
  if(!/^sha256:[a-f0-9]{64}$/.test(descriptor?.digest))throw new Error('Invalid OCI provenance digest');
  const text=execFileSync('tar',['-xOf',archive,`blobs/sha256/${descriptor.digest.slice(7)}`],{maxBuffer:16*1024*1024});
  if(`sha256:${createHash('sha256').update(text).digest('hex')}`!==descriptor.digest)throw new Error('OCI provenance digest mismatch');
  return JSON.parse(text.toString());
 };
 const index=json('index.json');
 if(!Array.isArray(index.manifests))throw new Error('Invalid OCI provenance index');
 const expected=index.manifests.find(m=>m.digest===expectedDigest);
 if(expectedDigest && !expected)throw new Error('Release metadata identity does not match OCI archive');
 const manifests=[]; const seen=new Set();
 function visit(descriptors,depth=0){
  if(depth>16 || !Array.isArray(descriptors))throw new Error('Invalid OCI provenance index nesting');
  for(const d of descriptors){
   if(seen.has(d.digest))continue;seen.add(d.digest);
   const value=blob(d);
   if(value.manifests)visit(value.manifests,depth+1);else manifests.push({digest:d.digest,value});
  }
 }
 // An expected index authorizes only its own hash-validated reachable graph.
 visit(expected?[expected]:index.manifests);
 const images=manifests.filter(m=>!(m.value.layers??[]).some(l=>l.mediaType==='application/vnd.in-toto+json'));
 // Direct image manifests carry their attestations as siblings in the layout.
 // Keep the subject set fixed before visiting those possible proof containers.
 if(expected && images.some(m=>m.digest===expectedDigest))visit(index.manifests);
 const provenance=[];const covered=new Set();
 for(const manifest of manifests)for(const layer of manifest.value.layers??[]) {
  if(layer.mediaType!=='application/vnd.in-toto+json')continue;
  const statement=blob(layer);
  if(!/^https:\/\/slsa.dev\/provenance\//.test(statement.predicateType??''))continue;
  const subjects=images.filter(m=>Array.isArray(statement.subject) && statement.subject.some(s=>s?.digest?.sha256===m.digest.slice(7)));
  if(!subjects.length)continue;
  for(const subject of subjects)covered.add(subject.digest);
  provenance.push(statement);
 }
 if(!provenance.length || images.some(m=>!covered.has(m.digest)))throw new Error('Release image has no bound SLSA provenance for every expected image manifest');
 return provenance;
}
