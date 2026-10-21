import test from 'node:test';
import assert from 'node:assert/strict';
test('input updater rejects unverified mutable references and only accepts SHA256/commit identities',async()=>{
 const {verifiedDigest,verifiedActionCommit}=await import('../../scripts/update-build-inputs.mjs');
 assert.equal(verifiedDigest('sha256:'+'a'.repeat(64)),'sha256:'+'a'.repeat(64));
 for(const bad of ['',null,'latest','sha256:bad'])assert.throws(()=>verifiedDigest(bad));
 assert.equal(verifiedActionCommit('b'.repeat(40)),'b'.repeat(40));
 for(const bad of ['v7','',null,'b'.repeat(39)])assert.throws(()=>verifiedActionCommit(bad));
});
