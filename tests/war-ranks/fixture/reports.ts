import { createReportHandlers } from '../../../src/lib/report-handler';
import { getUserAuth, requireFreshUserAuth, getRequestTornKey } from '../../../src/lib/auth';
import { generateSnapshot, readSnapshot, ReportError } from '../../../src/lib/report-snapshot';
const id='12345678-1234-4234-8234-123456789abc';
const legacyId='22345678-1234-4234-8234-123456789abc';
const snapshot=generateSnapshot([],[],{factionId:55523,from:1,to:2,warId:null,outcome:'unknown',outcomeSource:'unspecified',generatedAt:1,rosterAt:1,roster:[{id:123,name:'Synthetic Commander',role:'Commander'}],coverage:{status:'unknown',attacks:0,revives:0}});
snapshot.attacks.members[0].effectiveShares=1;
const legacy:any=structuredClone(snapshot);delete legacy.provenance;delete legacy.accolades;
const metadata=(legacy:boolean)=>({id:legacy?legacyId:id,name:legacy?'Legacy saved war':'Verified saved war',revision:1,created_at:1,updated_at:1,archived_at:null,trust:legacy?'legacy-unverified':'server-generated',ourFactionId:55523,opposingFactionName:'Saved opponent'});
export const reportStore={
 async list(factionId:number){if(factionId!==55523)throw new ReportError(404,'Not found');return {rows:[metadata(false),metadata(true)],hasMore:false};},
 async load(factionId:number,ref:string){if(factionId!==55523 || ![id,legacyId,'Verified saved war','Legacy saved war'].includes(ref))throw new ReportError(404,'Not found');const old=ref===legacyId||ref==='Legacy saved war';return {...(old?readSnapshot(legacy,55523,false):{...snapshot,payout:{budget:100,distribution:[{memberId:123,member:'Synthetic Commander',shares:1,amount:100,enabled:true,paid:true,paidBy:'Saved leader'}]}}),report:metadata(old)};},
 async history(){return {rows:[metadata(false)],hasMore:false};},
 async save(){throw new Error('Fixture forbids writes');},async archive(){throw new Error('Fixture forbids writes');},
};
export const snapshotSecret=new Uint8Array(32).fill(7);
export const liveSnapshot=async()=>snapshot;
export const reportHandlers=createReportHandlers({auth:getUserAuth,freshAuth:requireFreshUserAuth,key:getRequestTornKey,store:reportStore as any,secret:snapshotSecret,live:liveSnapshot,audit:async()=>{}});
