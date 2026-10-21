import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPermissionMutationHandler } from '../../src/lib/admin-permissions-handler';
import { createSecurityEventRecorder } from '../../src/lib/security-events';
const leader={id:10,name:'private-actor',factionId:55523,position:'Leader'};
test('unknown permission intent remains neutral through auth denial/failure and malformed bodies',async()=>{
  for(const mode of ['anonymous','member','auth-failure','bad-json','bad-schema']){
    const lines:string[]=[];const requestId=randomUUID();let keyReads=0;
    const request=new Request('https://fixture.test/api/admin/users',{method:'POST',body:mode==='bad-json'?'{':JSON.stringify({userId:22,can_edit_guides:mode==='bad-schema'?'private-revoke':false})});
    const handler=createPermissionMutationHandler({authenticate:async()=>{if(mode==='auth-failure')throw new Error('private SQL credential');return mode==='anonymous'?null:{...leader,position:mode==='member'?'Member':'Leader'};},
      getKey:async()=>{keyReads++;assert.fail('Authorization and schema must precede credential access');},fetchRoster:async()=>assert.fail('No upstream'),persist:async()=>assert.fail('No write'),
      requestId:()=>requestId,recordEvent:createSecurityEventRecorder({stderr:line=>lines.push(line)})});
    const response=await handler(request);assert.equal(response.status,mode==='anonymous'?401:mode==='member'?403:mode==='auth-failure'?500:400);
    assert.equal(request.bodyUsed,['bad-json','bad-schema'].includes(mode));assert.equal(keyReads,0);
    const events=lines.map(line=>JSON.parse(line));assert.equal(events.length,1);assert.equal(events[0].action,'guide_edit_change');assert.equal(events[0].outcome,mode==='auth-failure'?'failure':'denied');assert.equal(events[0].scope.targetActorId,undefined);assert.equal(events[0].requestId,response.headers.get('X-Request-Id'));assert.equal(events[0].requestId,requestId);
    assert.doesNotMatch(lines.join(''),/private-|credential|SQL|\/api\//);
  }
});

for(const grant of [true,false])test(`validated permission ${grant?'grant':'revoke'} keeps specific intent and postcommit success`,async()=>{
  const lines:string[]=[];let committed=false;
  const record=createSecurityEventRecorder({stderr:line=>{assert.equal(committed,true);lines.push(line);}});
  const handler=createPermissionMutationHandler({authenticate:async()=>leader,getKey:async()=>'synthetic-server-key',
    fetchRoster:async faction=>Response.json({members:faction===53765?[{id:22,name:'private-target'}]:[]}),persist:async row=>{assert.equal(row.can_edit_guides,grant);committed=true;},recordEvent:record});
  const response=await handler(new Request('https://fixture.test/api/admin/users',{method:'POST',body:JSON.stringify({userId:22,can_edit_guides:grant})}));assert.equal(response.status,200);
  const event=JSON.parse(lines[0]);assert.equal(event.action,grant?'guide_edit_grant':'guide_edit_revoke');assert.equal(event.outcome,'success');assert.equal(event.scope.targetActorId,22);assert.doesNotMatch(lines.join(''),/private-|synthetic-server-key/);
});
