import pg from 'pg';
import {SharedTornBudget} from '../../src/lib/shared-torn-budget';
const pool=new pg.Pool({connectionString:process.env.IMPORT_TEST_DATABASE_URL,options:'-c search_path=imports_budget_test,public'});
let accepted=0;
try{
 const budget=new SharedTornBudget(pool);
 for(let n=0;n<Number(process.argv[3]);n++)try{await budget.reserve(process.argv[2]);accepted++;}catch(e){if((e as {status?:number}).status!==429)throw e;}
 process.stdout.write(String(accepted));
}catch{process.stderr.write('shared-budget child failed');process.exitCode=1;}finally{await pool.end();}
