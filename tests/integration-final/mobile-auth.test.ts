import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
test('synthetic mobile shell auth keeps the actual sign-in route anonymous at both bases',async()=>{
 const source=readFileSync(new URL('../mobile-design/fixture/auth.ts',import.meta.url),'utf8');
 for(const base of ['/','/palanaeum/']){
  const compiled=ts.transpileModule(source.replaceAll('import.meta.env.BASE_URL',JSON.stringify(base)),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  const module={exports:{} as any};vm.runInNewContext(compiled,{module,exports:module.exports,URL});
  const prefix=base.replace(/\/$/,'');
  assert.equal(await module.exports.getUserAuth(new Request(`http://fixture.test${prefix}/login`)),null);
  assert.equal((await module.exports.getUserAuth(new Request(`http://fixture.test${prefix}/`))).id,999);
 }
});
