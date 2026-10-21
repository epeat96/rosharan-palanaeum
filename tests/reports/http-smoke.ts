import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseSessionToken } from '../helpers/session-fixture';
import { generateSnapshot } from '../../src/lib/report-snapshot';
import { ReportStore } from '../../src/lib/report-store';
// Explicit HTTP smoke only; no real Torn credentials or application database.
assert.equal(process.env.REPORT_HTTP_SMOKE,'1');
assert.equal(process.env.DATABASE_URL,'postgresql://rosharan_ci:ci-only@127.0.0.1:5463/rosharan_ci');
const base=process.env.REPORT_HTTP_BASE??'';assert.ok(['','/palanaeum'].includes(base));
const origin='http://127.0.0.1:4603';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
const actor={id:987,name:'HTTP Fixture',factionId:55523,position:'Leader'};
const name=`HTTP-${Date.now()}`;
const attack:any={id:1,started:150,attacker_id:7,attacker_name:'Old',attacker_faction_id:55523,defender_id:8,defender_name:'Enemy',defender_faction_id:42,defender_faction_name:'Enemy',mod_war:2,chain:1,result:'Hospitalized',respect_gain:1,mod_fair_fight:2};
const snapshot=generateSnapshot([attack],[],{factionId:55523,from:100,to:200,warId:null,outcome:'victory',outcomeSource:'leadership-override',generatedAt:200,rosterAt:200,roster:[{id:7,name:'HTTP Frozen',role:'Recruit'}],coverage:{status:'unknown',attacks:1,revives:0}});
const tokens:Awaited<ReturnType<typeof databaseSessionToken>>[]=[];
try{
 const saved=await new ReportStore(pool).save(actor,{operation:'create',name,snapshot});
 for(const identity of [actor,{...actor,factionId:53765}])tokens.push(await databaseSessionToken(pool,identity,process.env.SESSION_ENCRYPTION_KEY!,process.env.JWT_SECRET!));
 const request=(path:string,foreign=false)=>fetch(`${origin}${base}${path}`,{headers:{Cookie:`rosharan_jwt=${tokens[foreign?1:0].token}`},redirect:'manual'});
 const loaded=await request(`/api/war/reports/id/${saved.id}`);assert.equal(loaded.status,200);assert.equal(loaded.headers.get('Cache-Control'),'private, no-store');
 const data=await loaded.json();assert.deepEqual(data.attacks,snapshot.attacks);assert.deepEqual(data.accolades,snapshot.accolades);assert.equal(data.warResult,'victory');
 assert.equal((await request(`/api/war/reports/${encodeURIComponent(name)}`)).status,200);
 const page=await request(`/war/accolades?reportId=${saved.id}&revision=1&isVictory=false`);assert.equal(page.status,200);const html=await page.text();assert.ok(html.includes('HTTP Frozen'));assert.ok(html.includes('Highest Valid Score'));assert.ok(html.includes(`href="${base}/war"`));
 assert.equal((await request(`/api/war/reports/id/${saved.id}`,true)).status,404);
 const anonymous=await fetch(`${origin}${base}/api/war/reports`,{redirect:'manual'});assert.equal(anonymous.status,401);
 if(base)assert.ok([401,404].includes((await fetch(`${origin}/api/war/reports`,{redirect:'manual'})).status));
 console.log(`PASS actual HTTP report/name/ID/accolades/faction/no-store/base checks at ${base||'/'}`);
}finally{
 await pool.query('DELETE FROM reports WHERE name=$1',[name]);for(const token of tokens)await token.revoke();await pool.end();
}
