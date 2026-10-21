import { readFile, writeFile, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { validateRuntimeDatabase } from './deployment-db-role.mjs';
const healthFile=process.env.IMPORT_WORKER_HEALTH_FILE??'/tmp/palanaeum-import-worker.json';
if(process.argv.includes('--healthcheck')){
  try{
    const health=JSON.parse(await readFile(healthFile,'utf8'));
    if(!Number.isInteger(health.pid)||!Number.isFinite(health.updatedAt)||Date.now()-health.updatedAt>30_000)throw new Error('stale');
    process.kill(health.pid,0);
  }catch{process.exitCode=1;}
}else{
  // Discard an earlier process's marker before validation. Healthcheck-only mode
  // stays independent of configuration and does not connect to the database.
  await unlink(healthFile).catch(()=>{});
  try { await validateRuntimeDatabase(); }
  catch {
    console.error('Import worker startup rejected: database configuration or role is unsafe or unavailable');
    process.exit(1);
  }
  const [{getPool},{ImportJobStore},{runImportJob},{getSessionTornKey}]=await Promise.all([
    import('../src/lib/db'),import('../src/lib/import-job-store'),import('../src/lib/import-job-worker'),import('../src/lib/sessions'),
  ]);
  const pool=getPool(),store=new ImportJobStore(pool),workerId=randomUUID();let stopping=false,healthBusy=false;
  const stop=()=>{stopping=true;};process.on('SIGTERM',stop);process.on('SIGINT',stop);
  const health=async()=>{
    if(healthBusy||stopping)return;healthBusy=true;
    try{await pool.query('SELECT 1');await writeFile(healthFile,JSON.stringify({pid:process.pid,updatedAt:Date.now()}),{mode:0o600});}
    catch{await unlink(healthFile).catch(()=>{});}finally{healthBusy=false;}
  };
  const timer=setInterval(()=>void health(),10_000);timer.unref();
  try{
    do{
      try{
        const job=await store.claim(workerId);await health();
        if(job)await runImportJob(store,job,{getCredential:getSessionTornKey,shouldStop:()=>stopping});
        else if(!process.argv.includes('--once'))await new Promise(resolve=>setTimeout(resolve,1000));
      }catch{
        // No exception/URL/SQL/credential enters diagnostics. Pending/expired leases recover automatically.
        console.error('Import worker database unavailable; retrying');await unlink(healthFile).catch(()=>{});
        if(process.argv.includes('--once')){process.exitCode=1;break;}
        await new Promise(resolve=>setTimeout(resolve,1000));
      }
    }while(!stopping&&!process.argv.includes('--once'));
  }finally{
    clearInterval(timer);process.off('SIGTERM',stop);process.off('SIGINT',stop);
    await unlink(healthFile).catch(()=>{});await pool.end();
  }
}
