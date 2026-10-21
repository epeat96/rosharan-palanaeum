// Loaded only by the disposable production-browser process, never app code.
import { readFileSync } from 'node:fs';
const statePath=process.env.INTEGRATION_UPSTREAM_STATE;
if(!statePath?.startsWith('/tmp/audit2-browser-'))throw new Error('Missing isolated synthetic upstream state');
const realFetch=globalThis.fetch;
globalThis.fetch=async(input,options)=>{
  const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
  if(['127.0.0.1','localhost','[::1]'].includes(url.hostname))return realFetch(input,options);
  const state=JSON.parse(readFileSync(statePath,'utf8'));
  const identity=state.identities.find(identity=>identity.key===url.searchParams.get('key'));
  if(url.origin!=='https://api.torn.com'||!identity)throw new Error('External network disabled for integration browser');
  if(identity.unavailable)return Response.json({error:{code:5}},{status:503});
  if(url.pathname==='/v2/user')return Response.json({profile:{id:identity.id,name:identity.name},faction:{id:identity.factionId,name:'Synthetic family faction',position:identity.position}});
  if(/^\/v2\/faction\/(55523|53765|56416)\/members$/.test(url.pathname))return Response.json({members:state.identities.filter(user=>user.factionId===Number(url.pathname.split('/')[3])).map(user=>({
    id:user.id,name:user.name,position:user.position,level:50,days_in_faction:30,is_revivable:true,is_on_wall:false,is_in_oc:false,
    status:{state:'Okay',description:'Okay'},last_action:{status:'Online',relative:'Now',timestamp:Math.floor(Date.now()/1000)},
  }))});
  throw new Error('Unexpected synthetic upstream operation');
};
