import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPayoutMutation } from '../../src/lib/payout-service';
const actor={id:99,name:'Leader',factionId:55523,position:'Leader'};
const report={meta:{ourFactionId:55523},attacks:{members:[{attackerId:7,member:'Member',effectiveShares:1}]}};
const body={action:'accept',budget:10,remainder:0,distribution:[{memberId:7,amount:10,shares:1,enabled:true}]};
test('legacy and archived reports cannot seed new payout eligibility',()=>{
  assert.throws(()=>applyPayoutMutation(report,body,actor,'now'),{status:409});
  assert.throws(()=>applyPayoutMutation({...report,provenance:{trust:'server-generated'},reportArchived:true},body,actor,'now'),{status:409});
});
test('legacy frozen payouts remain read-only for confirmations and corrections',()=>{
  const payout={budget:10,remainder:0,distribution:[{memberId:7,member:'Member',amount:10,shares:1,enabled:true,paid:false,paymentRevision:0,paymentHistory:[]}]};
  assert.throws(()=>applyPayoutMutation({...report,payout},{action:'confirm',memberId:7,expectedRevision:0},actor,'now'),{status:409});
  assert.throws(()=>applyPayoutMutation({...report,payout:{...payout,distribution:[{...payout.distribution[0],paid:true}]}},{action:'correct',memberId:7,expectedRevision:0,reason:'Reversed'},actor,'later'),{status:409});
  assert.equal(payout.distribution[0].paid,false);
});
