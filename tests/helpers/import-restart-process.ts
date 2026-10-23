import pg from 'pg';
import {FixtureImportJobStore} from './import-session-fixture';
import {runImportJob} from '../../src/lib/import-job-worker';
const pool=new pg.Pool({connectionString:process.env.IMPORT_TEST_DATABASE_URL,options:'-c search_path=imports_test,public'});
const store=new FixtureImportJobStore(pool);
try{
 const claim=await store.claim(`process-${process.argv[2]}`);if(!claim)throw new Error('fixture has no job');
 if(process.argv[2]==='first'){
  await store.commitPage(claim.id,claim.leaseToken,'attacks',[{id:801,started:10}],30);
  process.stdout.write('checkpoint\n');setInterval(()=>{},1000);
 }else{
  if(claim.stages.attacks.checkpoint!==30)throw new Error('fixture did not resume');
  await runImportJob(store,claim,{getCredential:async()=> 'synthetic-process-key',delay:async()=>{},fetchApi:async url=>{
   const u=new URL(url);if(u.pathname==='/v2/user')return new Response(JSON.stringify({profile:{id:7},faction:{id:55523,position:'Commander'}}));
   const kind=u.pathname.endsWith('attacks')?'attacks':'revives';
   if(kind==='attacks'&&u.searchParams.get('from')!=='30')throw new Error('old cursor replayed');
   return new Response(JSON.stringify({[kind]:[{id:kind==='attacks'?802:803,started:40,timestamp:40}],_metadata:{links:{next:null}}}));
  }});
  process.stdout.write('resumed\n');await pool.end();
 }
}catch{process.stderr.write('restart child failed');process.exitCode=1;await pool.end();}
