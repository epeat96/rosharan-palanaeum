import {fixtureState} from '../../../torn-fixture';
export const POST=async({request}:{request:Request})=>{const body=await request.json();fixtureState.position=body.position??'Leader';fixtureState.outage=body.outage===true;fixtureState.invalidKey=body.invalidKey===true;return Response.json({ok:true});};
