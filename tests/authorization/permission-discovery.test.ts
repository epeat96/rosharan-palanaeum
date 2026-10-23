import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
process.env.NODE_ENV='development';process.env.JWT_SECRET='capability-discovery-fixture-not-for-production';
process.env.DATABASE_URL='postgresql://dummy:dummy@127.0.0.1:1/disposable';
const {unitSessionToken}=await import('../helpers/session-fixture');
const {sessionService}=await import('../../src/lib/sessions');
const {db}=await import('../../src/lib/db');
const {GET}=await import('../../src/pages/api/users/me');
test('concurrent capability discovery shares only in-flight fresh authority and rechecks the next request',async t=>{
 const auth={id:123,name:'Fixture',factionId:55523,position:'Leader'};const token=await unitSessionToken(auth);
 let release!:()=>void;const pending=new Promise<void>(resolve=>release=resolve);let calls=0;
 t.mock.method(sessionService,'resolve',async(_id:any,_jti:any,fresh:any)=>{assert.equal(fresh,true);calls++;await pending;return {id:'fixture',key:'synthetic',auth};});
 t.mock.method(db,'select',()=>({from:()=>({where:()=>({limit:async()=>[]})})}) as any);
 const request=()=>new Request('https://app.test/api/users/me',{headers:{Cookie:`rosharan_jwt=${token}`}});
 const first=GET({request:request()} as any),second=GET({request:request()} as any);
 await setImmediate();release();
 const responses=await Promise.all([first,second]);assert.deepEqual(responses.map(r=>r.status),[200,200]);assert.equal(calls,1);
 auth.position='Bondsmith';const downgraded=await GET({request:request()} as any);assert.equal(downgraded.status,200);
 assert.equal((await downgraded.json()).can_manage_reports,false);assert.equal(calls,2);
});
test('simultaneous dev-role discovery never shares effective authority across different role cookies',async t=>{
 const auth={id:123,name:'Fixture',factionId:55523,position:'Commander'};const token=await unitSessionToken(auth);
 let calls=0;t.mock.method(sessionService,'resolve',async()=>{calls++;await setImmediate();return {id:'fixture',key:'synthetic',auth};});
 t.mock.method(db,'select',()=>({from:()=>({where:()=>({limit:async()=>[]})})}) as any);
 const roles=['Recruit','Commander'];
 const results=await Promise.all(roles.map(role=>GET({request:new Request('http://localhost/api/users/me',{headers:{Cookie:`rosharan_jwt=${token}; rosharan_dev_role=${role}`}})} as any)));
 assert.equal(calls,2);
 for(const [index,response] of results.entries()){assert.equal(response.status,200);const body=await response.json();assert.equal(body.position,roles[index]);assert.equal(body.can_manage_reports,index===1);}
});
