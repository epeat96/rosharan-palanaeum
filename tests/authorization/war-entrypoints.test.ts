import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NODE_ENV='development';
process.env.DATABASE_URL='postgresql://dummy:dummy@127.0.0.1:1/disposable';
process.env.JWT_SECRET='rank-entrypoint-fixture-secret-not-for-production';
const {unitSessionToken}=await import('../helpers/session-fixture');
const {db}=await import('../../src/lib/db');
const {reportStore}=await import('../../src/lib/report-runtime');
const entries = [
 ['GET',await import('../../src/pages/api/war/report')],
 ['GET',await import('../../src/pages/api/war/get-war-times')],
 ['GET',await import('../../src/pages/api/war/raw-events')],
 ['POST',await import('../../src/pages/api/war/reports/index')],
 ['DELETE',await import('../../src/pages/api/war/reports/[name]')],
 ['PATCH',await import('../../src/pages/api/war/reports/id/[id]/index')],
 ['POST',await import('../../src/pages/api/war/payouts')],
 ['POST',await import('../../src/pages/api/war/fetch-attacks')],
 ['POST',await import('../../src/pages/api/war/fetch-revives')],
 ['POST',await import('../../src/pages/api/war/clear')],
 ['GET',await import('../../src/pages/api/war/import-jobs/index')],
 ['POST',await import('../../src/pages/api/war/import-jobs/index')],
 ['GET',await import('../../src/pages/api/war/import-jobs/[id]/index')],
 ['POST',await import('../../src/pages/api/war/import-jobs/[id]/retry')],
 ['POST',await import('../../src/pages/api/war/import-jobs/[id]/cancel')],
] as const;
test('every public live/raw/import/report/payout entrypoint denies all low ranks without database or Torn calls',async t=>{
 let touched=0;const forbidden=()=>{touched++;throw new Error('Forbidden side effect');};
 t.mock.method(globalThis,'fetch',forbidden);
 for(const method of ['select','insert','delete','update'] as const)t.mock.method(db,method,forbidden);
 for(const method of ['save','archive'] as const)t.mock.method(reportStore,method,forbidden);
 for(const position of ['Recruit','Squire','Knight','Bondsmith','Member','unknown','Commander assistant']) {
  const token=await unitSessionToken({id:123,name:'Fixture',factionId:55523,position});
  for(const [method,module] of entries)for(const base of ['', '/palanaeum']) {
   const req=new Request(`https://app.test${base}/api/war/report?from=1&to=2&warId=1`,{method,headers:{Cookie:`rosharan_jwt=${token}`},...(['GET','DELETE'].includes(method)?{}:{body:'{'})});
   const response=await (module as any)[method]({request:req,params:{id:'12345678-1234-4234-8234-123456789abc',name:'saved'}});
   assert.equal(response.status,403,`${position} ${method} ${Object.keys(module)} ${base}`);
   assert.equal(response.headers.get('Cache-Control'),'private, no-store');
  }
 }
 assert.equal(touched,0);
});
test('freshly demoted import authority denies every operation before credential or job access',async()=>{
 const {createImportJobApi}=await import('../../src/lib/import-job-api');
 let touched=0;const forbidden=async()=>{touched++;throw new Error();};
 const api=createImportJobApi({getAuth:async()=>({id:123,name:'Commander',factionId:55523,position:'Commander'}),getFreshAuth:async()=>({id:123,name:'Member',factionId:55523,position:'Bondsmith'}),getSessionId:forbidden,getKey:forbidden,getStore:forbidden,recordEvent:async()=>{}});
 for(const operation of ['list','start','get','cancel','retry','clear'] as const)assert.equal((await api[operation](new Request('https://app.test/api/war/import-jobs'),'12345678-1234-4234-8234-123456789abc')).status,403,operation);
 assert.equal(touched,0);
});
test('real session refresh blocks a Commander demoted after login before live generation or payout writes',async t=>{
 const identity={id:456,name:'Previously Commander',factionId:53765,position:'Commander'};
 const token=await unitSessionToken(identity,'synthetic-demoted-commander-key');
 identity.position='Knight';let touched=0;const forbidden=()=>{touched++;throw new Error('Must not write');};
 t.mock.method(db,'select',forbidden);t.mock.method(db,'update',forbidden);t.mock.method(globalThis,'fetch',forbidden);
 for(const [method,module] of entries){
  const request=new Request('https://app.test/api/war/report?from=1&to=2',{method,headers:{Cookie:`rosharan_jwt=${token}`},...(['GET','DELETE'].includes(method)?{}:{body:'{'})});
  assert.equal((await (module as any)[method]({request,params:{id:'12345678-1234-4234-8234-123456789abc',name:'saved'}})).status,403);
 }
 assert.equal(touched,0);
});
