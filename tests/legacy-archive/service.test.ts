import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPayoutMutation } from '../../src/lib/payout-service';
const actor={id:1,name:'Leader',factionId:53765,position:'Leader'};
test('legacy payout service rejects acceptance, confirmation and correction before modifying historical allocations',()=>{
  for(const provenance of [undefined,{version:1,trust:'legacy-unverified'}]) {
    for(const paid of [true,false]) {
      const report={meta:{ourFactionId:53765},provenance,payout:{budget:10,distribution:[{memberId:7,member:'Historical',amount:10,shares:1,enabled:true,paid}]}};
      for(const action of ['accept','confirm','correct']) assert.throws(()=>applyPayoutMutation(report,{action,memberId:7,expectedRevision:0,reason:'Reversed'},actor,'now'),{status:409});
      assert.equal(report.payout.distribution[0].paid,paid);
    }
  }
});
