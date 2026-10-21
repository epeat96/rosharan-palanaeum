import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const requireVite=createRequire(import.meta.resolve('vite'));
const {transform}=requireVite('lightningcss');
test('published guide styles parse with the actual production CSS minifier',()=>{
  assert.doesNotThrow(()=>transform({filename:'guide-content.css',code:readFileSync(new URL('../../src/styles/guide-content.css',import.meta.url)),minify:true}));
});
