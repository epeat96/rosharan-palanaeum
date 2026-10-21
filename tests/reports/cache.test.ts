import test from 'node:test';import assert from 'node:assert/strict';
import { SnapshotCache } from '../../src/lib/report-cache';
import { generateSnapshot } from '../../src/lib/report-snapshot';
const snapshot=()=>generateSnapshot([],[],{factionId:55523,from:1,to:2,warId:null,outcome:'unknown',outcomeSource:'unspecified',generatedAt:2,rosterAt:2,roster:[],coverage:{status:'unknown',attacks:0,revives:0}});
test('live accolades cache is faction bound, immutable, expiring and bounded',()=>{
 let now=0;const cache=new SnapshotCache({maxEntries:1,maxBytes:100000,ttlMs:20,now:()=>now});const s=snapshot();const id=cache.put(s);
 s.warResult='defeat';assert.equal(cache.get(id,55523).warResult,'unknown');assert.throws(()=>cache.get(id,53765),{status:404});
 const next=cache.put(snapshot());assert.throws(()=>cache.get(id,55523),{status:410});now=21;assert.throws(()=>cache.get(next,55523),{status:410});
});
