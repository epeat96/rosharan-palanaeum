// Process-local upstream boundary for the actual standalone SSR browser smoke.
// Only synthetic game authority exists here; external traffic fails closed.
const syntheticKey=process.env.CI_SMOKE_UPSTREAM_KEY;
if(!/^[a-f0-9]{32}$/.test(syntheticKey??''))throw new Error('Missing synthetic browser upstream fixture');
const networkFetch=globalThis.fetch;
globalThis.fetch=async(input,options)=>{
 const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
 if(['127.0.0.1','localhost','[::1]'].includes(url.hostname))return networkFetch(input,options);
 if(url.origin==='https://api.torn.com'&&url.searchParams.get('key')===syntheticKey){
  if(url.pathname==='/v2/user')return Response.json({profile:{id:100,name:'CI Member 1'},faction:{id:55523,name:'Rosharan Alliance',position:'Knight'}});
  if(url.pathname==='/v2/faction/55523/members')return Response.json({members:[{id:100,name:'CI Member 1',position:'Knight'},{id:101,name:'CI Member 2',position:'Knight'}]});
 }
 throw new Error('External network disabled for disposable browser smoke');
};
