import test from 'node:test';
import assert from 'node:assert/strict';
import { createReportHandlers } from '../../src/lib/report-handler';
import { generateSnapshot, sealSnapshot } from '../../src/lib/report-snapshot';
const actor={id:99,name:'Leader',factionId:55523,position:'Leader'};
const secret=new Uint8Array(32).fill(8);
const snapshot=generateSnapshot([],[],{factionId:55523,from:1,to:2,warId:null,outcome:'victory',outcomeSource:'leadership-override',generatedAt:2,rosterAt:2,roster:[],coverage:{status:'unknown',attacks:0,revives:0}});
const request=(value:any)=>new Request('https://app.test/sub/api/war/reports',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(value)});
function setup(auth:any=actor){let saved:any;const h=createReportHandlers({auth:async()=>auth,freshAuth:async()=>auth,key:async()=>'dummy',store:{save:async(_actor:any,input:any)=>{saved=input;return{id:'123',name:input.name,revision:1};}} as any,secret,live:async()=>snapshot});return {h,saved:()=>saved};}
test('save rejects arbitrary client JSON; verified token carries range and explicit latest outcome',async()=>{
 const s=setup();assert.equal((await s.h.save(request({name:'War',operation:'create',data:snapshot}))).status,400);
 const response=await s.h.save(request({name:'War',operation:'create',snapshotToken:await sealSnapshot(snapshot,secret),warResult:'defeat'}));
 assert.equal(response.status,200);assert.equal(s.saved().snapshot.warResult,'defeat');assert.equal(s.saved().snapshot.provenance.from,1);
 assert.equal(s.saved().snapshot.provenance.outcomeSource,'leadership-override');
});
test('auth happens before body parsing; invalid operation/revision and oversized body fail safely',async()=>{
 assert.equal((await setup(null).h.save(request('bad'))).status,401);
 const token=await sealSnapshot(snapshot,secret);const s=setup();
 for(const body of [{operation:'replace',name:'x',snapshotToken:token},{operation:'oops',name:'x',snapshotToken:token},{operation:'create',name:'x',snapshotToken:token,data:{evil:true}}]) assert.equal((await s.h.save(request(body))).status,400);
 assert.equal((await s.h.save(request({name:'x',operation:'create',snapshotToken:'x'.repeat(1600001)}))).status,413);
});
test('report mutation audit correlation contains only trusted actor/scope and no snapshot/name',async()=>{
 const {createSecurityEventRecorder}=await import('../../src/lib/security-events');const lines:string[]=[];
 const audit=createSecurityEventRecorder({sink:async line=>{lines.push(line);}});
 const requestId='12345678-1234-4234-8234-123456789abc';
 const h=createReportHandlers({auth:async()=>actor,freshAuth:async()=>actor,key:async()=>'dummy',store:{save:async()=>({id:'uuid',name:'sensitive-report-name',revision:1})} as any,secret,live:async()=>snapshot,audit,requestId:()=>requestId});
 const result=await h.save(request({name:'sensitive-report-name',operation:'create',snapshotToken:await sealSnapshot(snapshot,secret)}));
 assert.equal(result.status,200);assert.equal(result.headers.get('X-Request-Id'),requestId);
 assert.equal(lines.length,1);const event=JSON.parse(lines[0]);assert.equal(event.action,'report_create');assert.equal(event.requestId,requestId);assert.equal(event.actorId,actor.id);assert.equal(event.outcome,'success');assert.ok(!lines[0].includes('sensitive-report-name'));assert.ok(!lines[0].includes('snapshotToken'));
});
test('root and subpath handlers restore frozen range/outcome and deny all writes to members',async()=>{
 for(const base of ['', '/palanaeum']) {
  const h=createReportHandlers({auth:async()=>actor,freshAuth:async()=>({...actor,position:'Member'}),key:async()=>'dummy',store:{load:async()=>({...snapshot,report:{id:'12345678-1234-4234-8234-123456789abc',revision:3}})} as any,secret,live:async()=>snapshot,audit:async()=>{}});
  const result=await h.load(new Request(`https://app.test${base}/api/war/reports/id/12345678-1234-4234-8234-123456789abc?revision=3`),'12345678-1234-4234-8234-123456789abc');
  assert.equal(result.status,200);const data=await result.json();assert.equal(data.provenance.from,1);assert.equal(data.warResult,'victory');assert.equal(data.report.revision,3);
  assert.equal((await h.archive(new Request(`https://app.test${base}/api/war/reports/id/12345678-1234-4234-8234-123456789abc`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({operation:'archive',expectedRevision:3})}),'12345678-1234-4234-8234-123456789abc')).status,403);
 }
});
test('archive/restore/replace report audits record confirmed success, conflict denial and storage failure',async()=>{
 const {createSecurityEventRecorder}=await import('../../src/lib/security-events');const {ReportError}=await import('../../src/lib/report-snapshot');const events:any[]=[];
 const audit=createSecurityEventRecorder({sink:async line=>{events.push(JSON.parse(line));}});
 const id='12345678-1234-4234-8234-123456789abc';
 let fail=false;
 const h=createReportHandlers({auth:async()=>actor,freshAuth:async()=>actor,key:async()=>'dummy',store:{archive:async(_a:any,_id:any,revision:number)=>{if(revision===9)throw new ReportError(409,'Changed');if(fail)throw new Error('database secret detail');return{id,revision:2};},save:async()=>({id,revision:3})} as any,secret,live:async()=>snapshot,audit});
 const patch=(operation:string,expectedRevision=1)=>new Request(`https://app.test/api/war/reports/id/${id}`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({operation,expectedRevision})});
 assert.equal((await h.archive(patch('archive'),id)).status,200);
 assert.equal((await h.archive(patch('restore'),id)).status,200);
 assert.equal((await h.archive(patch('archive',9),id)).status,409);
 fail=true;assert.equal((await h.archive(patch('restore'),id)).status,500);
 assert.equal((await h.save(request({name:'War',operation:'replace',id,expectedRevision:2,snapshotToken:await sealSnapshot(snapshot,secret)}))).status,200);
 assert.deepEqual(events.map(e=>[e.action,e.outcome]),[['report_archive','success'],['report_restore','success'],['report_archive','denied'],['report_restore','failure'],['report_replace','success']]);
 assert.ok(!JSON.stringify(events).includes('database secret detail'));
});
