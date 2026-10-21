import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,mkdirSync,writeFileSync,rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const sha=s=>createHash('sha256').update(s).digest('hex');
test('release identity requires a real OCI SLSA attestation bound to image digest',async()=>{
 const dir=mkdtempSync(resolve(tmpdir(),'build-trust-oci-'));
 try {
  const blob=value=>{const text=JSON.stringify(value);const digest=sha(text);mkdirSync(resolve(dir,'blobs/sha256'),{recursive:true});writeFileSync(resolve(dir,'blobs/sha256',digest),text);return {digest:`sha256:${digest}`,size:Buffer.byteLength(text),mediaType:'application/vnd.oci.image.manifest.v1+json'};};
  const image=blob({schemaVersion:2,layers:[]});
  const statement={_type:'https://in-toto.io/Statement/v0.1',subject:[{name:'image',digest:{sha256:image.digest.slice(7)}}],predicateType:'https://slsa.dev/provenance/v0.2',predicate:{builder:{id:'fixture'}}};
  const layer={...blob(statement),mediaType:'application/vnd.in-toto+json'};
  const attestation=blob({schemaVersion:2,layers:[layer]});
  const nested=blob({schemaVersion:2,manifests:[image,attestation]});
  writeFileSync(resolve(dir,'index.json'),JSON.stringify({schemaVersion:2,manifests:[{...nested,mediaType:'application/vnd.oci.image.index.v1+json'}]}));
  const archive=resolve(dir,'image.tar');execFileSync('tar',['-cf',archive,'index.json','blobs'],{cwd:dir});
  const {readProvenance}=await import('../../scripts/release-provenance.mjs');
  assert.deepEqual(readProvenance(archive,nested.digest),[statement]);
  assert.throws(()=>readProvenance(archive,'sha256:'+'f'.repeat(64)),/identity/i);
  writeFileSync(resolve(dir,'index.json'),JSON.stringify({schemaVersion:2,manifests:[image]}));execFileSync('tar',['-cf',archive,'index.json','blobs'],{cwd:dir});
  assert.throws(()=>readProvenance(archive),/provenance/i);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
