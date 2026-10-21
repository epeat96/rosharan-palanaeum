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

// Real tar archives with independently hashed blobs catch cross-graph authorization.
function withArchive(run) {
 const dir=mkdtempSync(resolve(tmpdir(),'build-trust-subject-'));
 try {
  const blob=value=>{
   const text=JSON.stringify(value);const digest=sha(text);
   mkdirSync(resolve(dir,'blobs/sha256'),{recursive:true});
   writeFileSync(resolve(dir,'blobs/sha256',digest),text);
   return {digest:`sha256:${digest}`,size:Buffer.byteLength(text),mediaType:'application/vnd.oci.image.manifest.v1+json'};
  };
  const image=name=>blob({schemaVersion:2,annotations:{name},layers:[]});
  const index=manifests=>({...blob({schemaVersion:2,manifests}),mediaType:'application/vnd.oci.image.index.v1+json'});
  const attest=subject=>{
   const statement={_type:'https://in-toto.io/Statement/v0.1',subject:[{name:'image',digest:{sha256:subject.digest.slice(7)}}],predicateType:'https://slsa.dev/provenance/v0.2',predicate:{builder:{id:'independent-fixture'}}};
   const layer={...blob(statement),mediaType:'application/vnd.in-toto+json'};
   return {manifest:blob({schemaVersion:2,layers:[layer]}),statement,layer};
  };
  const archive=manifests=>{
   writeFileSync(resolve(dir,'index.json'),JSON.stringify({schemaVersion:2,manifests}));
   const file=resolve(dir,'image.tar');execFileSync('tar',['-cf',file,'index.json','blobs'],{cwd:dir});return file;
  };
  return run({dir,image,index,attest,archive});
 }finally{rmSync(dir,{recursive:true,force:true});}
}

test('unattested expected nested index cannot borrow an attested sibling image',async()=>{
 const {readProvenance}=await import('../../scripts/release-provenance.mjs');
 withArchive(({image,index,attest,archive})=>{
  const expected=index([image('expected-unattested')]);
  const other=image('unrelated');const proof=attest(other);
  assert.throws(()=>readProvenance(archive([expected,index([other,proof.manifest])]),expected.digest),/provenance|subject/i);
 });
});

test('selected nested graph returns only its own provenance through multiple index levels',async()=>{
 const {readProvenance}=await import('../../scripts/release-provenance.mjs');
 withArchive(({image,index,attest,archive})=>{
  const expected=image('expected');const proof=attest(expected);
  const selected=index([index([expected,proof.manifest])]);
  const other=image('other');const foreign=attest(other);
  assert.deepEqual(readProvenance(archive([selected,index([other,foreign.manifest])]),selected.digest),[proof.statement]);
 });
});

test('every image in the selected nested graph must have bound provenance',async()=>{
 const {readProvenance}=await import('../../scripts/release-provenance.mjs');
 withArchive(({image,index,attest,archive})=>{
  const a=image('attested-platform');const b=image('unattested-platform');const proof=attest(a);
  const selected=index([index([a,proof.manifest]),index([b])]);
  assert.throws(()=>readProvenance(archive([selected]),selected.digest),/provenance|subject/i);
 });
});

test('direct expected image accepts its matching sibling attestation only',async()=>{
 const {readProvenance}=await import('../../scripts/release-provenance.mjs');
 withArchive(({image,attest,archive})=>{
  const expected=image('expected');const proof=attest(expected);const other=image('other');const foreign=attest(other);
  assert.deepEqual(readProvenance(archive([expected,proof.manifest,other,foreign.manifest]),expected.digest),[proof.statement]);
  assert.throws(()=>readProvenance(archive([expected,other,foreign.manifest]),expected.digest),/provenance|subject/i);
 });
});

test('selected image and attestation blob tampering still fails hash validation',async()=>{
 const {readProvenance}=await import('../../scripts/release-provenance.mjs');
 for(const target of ['image','statement'])withArchive(({dir,image,index,attest,archive})=>{
  const expected=image('expected');const proof=attest(expected);const selected=index([expected,proof.manifest]);
  const descriptor=target==='image'?expected:proof.layer;
  writeFileSync(resolve(dir,'blobs/sha256',descriptor.digest.slice(7)),JSON.stringify({tampered:true}));
  assert.throws(()=>readProvenance(archive([selected]),selected.digest),/digest mismatch/i);
 });
});
