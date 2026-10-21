import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const source=readFileSync(new URL('../helpers/dependencies-mobile.mjs',import.meta.url),'utf8').replace(/^import .*;$/gm,'').replaceAll('import.meta.url',JSON.stringify('file:///synthetic/tests/helpers/dependencies-mobile.mjs'));
function run(existing=false){
 const calls=[];let thrown;
 try{vm.runInNewContext(source,{URL,fileURLToPath,console,existsSync:()=>existing,process:{env:{},execPath:'/synthetic/node'},spawnSync(_exe,args,options){calls.push({args,timeout:options.timeout});return args.includes('--background')?{status:null,error:new Error('Synthetic startup timeout')}:{status:0};}});}catch(error){thrown=error;}
 return{calls,thrown};
}
test('attempted background startup is stopped even if parent startup times out',()=>{
 const {calls,thrown}=run();assert.match(thrown.message,/background start failed/);
 assert.ok(calls[0].timeout>30000);assert.ok(calls.some(call=>call.args.includes('status')));assert.ok(calls.some(call=>call.args.includes('stop')));
 assert.ok(calls.every(call=>call.args.includes('/synthetic/tests/mobile-design/fixture/')));
});
test('an existing fixture lock is refused without starting or stopping its server',()=>{
 const {calls,thrown}=run(true);assert.match(thrown.message,/already has a server lock/);assert.deepEqual(calls,[]);
});
