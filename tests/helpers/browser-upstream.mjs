// Process-local upstream boundary for the actual standalone SSR browser smoke.
// Only synthetic game authority exists here; external traffic fails closed.
const syntheticKey=process.env.CI_SMOKE_UPSTREAM_KEY;
const commanderKey=process.env.CI_SMOKE_COMMANDER_KEY;
if([syntheticKey,commanderKey].some(key=>!/^[a-f0-9]{32}$/.test(key??''))||syntheticKey===commanderKey)throw new Error('Missing distinct synthetic browser upstream fixtures');
const networkFetch=globalThis.fetch;
globalThis.fetch=async(input,options)=>{
 const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
 if(['127.0.0.1','localhost','[::1]'].includes(url.hostname))return networkFetch(input,options);
 const key=url.searchParams.get('key');
 if(url.origin==='https://api.torn.com'&&[syntheticKey,commanderKey].includes(key)){
  const commander=key===commanderKey;
  if(url.pathname==='/v2/user')return Response.json({profile:commander?{id:102,name:'CI Commander'}:{id:100,name:'CI Member 1'},faction:{id:55523,name:'Rosharan Alliance',position:commander?'Commander':'Knight'}});
  if(url.pathname==='/v2/faction/55523/members')return Response.json({members:[{id:100,name:'CI Member 1',position:'Knight'},{id:101,name:'CI Member 2',position:'Knight'}]});
  if(commander&&url.pathname==='/v2/faction/42/rankedwarreport')return Response.json({rankedwarreport:{start:1,end:100,winner:55523,factions:[{id:55523,name:'Rosharan Alliance'},{id:999,name:'Disposable opponent'}]}});
 }
 throw new Error('External network disabled for disposable browser smoke');
};
