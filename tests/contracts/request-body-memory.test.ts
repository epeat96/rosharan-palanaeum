import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

test('300000 tiny chunks retain bounded heap while the request is still in flight', { timeout: 30000 }, async () => {
  const module = process.env.BODY_READER_MODULE ?? fileURLToPath(new URL('../../src/lib/request-body.ts', import.meta.url));
  const { stdout } = await promisify(execFile)(process.execPath, ['--expose-gc', '--import', 'tsx',
    fileURLToPath(new URL('./request-body-memory.mjs', import.meta.url)), module]);
  const result = JSON.parse(stdout);
  assert.equal(result.value, 0);
  assert.equal(result.chunks, 300000);
  assert.ok(result.retained < 16 * 1024 * 1024, `Reader retained ${result.retained} heap bytes for a 300001-byte bounded body`);
});
