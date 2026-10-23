export const fixtureState={outage:false,invalidKey:false,position:'Leader'};
// Only Torn transport is synthetic. Session issuance, encryption, DB lookup and revocation are real.
export async function fetchTornApi(url:string,key:string){
  if(fixtureState.outage)return Response.json({error:{code:9,error:'Fixture outage'}},{status:503});
  if(!url.startsWith('https://api.torn.com/v2/user?selections=basic,faction&key='))throw new Error('Unsupported fixture upstream');
  if(fixtureState.invalidKey||!['0123456789abcdef','fedcba9876543210'].includes(key))return Response.json({error:{code:2,error:'Invalid key'}});
  return Response.json({profile:{id:key==='0123456789abcdef'?123:124,name:key==='0123456789abcdef'?'Fixture Archivist':'Second Archivist'},faction:{id:55523,name:'Rosharan Alliance',position:fixtureState.position}});
}
export const fetchTornApiForRequest=fetchTornApi;
export function registerTornKeyOwner(){}
export function forgetTornKeyOwner(){}
