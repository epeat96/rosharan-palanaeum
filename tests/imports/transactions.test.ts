import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runDbTransaction} from '../../src/lib/db-transaction';
for(const fail of [false,true])test(`import transaction ${fail?'rolls back a failed write':'requires acknowledged commit'} and retains DB timeout protections`,async()=>{
 const statements:string[]=[];let released:unknown='unreleased';
 const connection={on(){},off(){},release(error:unknown){released=error;},async query(config:{text:string;values?:unknown[]}){
  statements.push(config.text);
  if(config.text.includes("set_config('statement_timeout'")){
   assert.ok(Number(config.values?.[0])>0&&Number(config.values?.[0])<=5000);assert.ok(Number(config.values?.[1])<=4000);
  }
  if(config.text==='write'&&fail)throw new Error('synthetic write failure');
  return {rows:[],rowCount:0,command:config.text.toUpperCase()};
 }};
 const work=()=>runDbTransaction({connect:async()=>connection} as never,async tx=>{await tx.query('write');return 'saved';});
 if(fail)await assert.rejects(work);else assert.equal(await work(),'saved');
 assert.equal(statements[0],'BEGIN');assert.equal(statements.at(-1),fail?'ROLLBACK':'COMMIT');assert.equal(released,fail?true:undefined);
});
