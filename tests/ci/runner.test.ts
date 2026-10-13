import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const runner = resolve('scripts/run-tests.mjs');
function fixture(files: Record<string, string>, args: string[] = []) {
  const cwd = mkdtempSync(resolve(tmpdir(), 'dependencies-runner-'));
  for (const [name, source] of Object.entries(files)) {
    const path = resolve(cwd, name);
    mkdirSync(resolve(path, '..'), { recursive: true });
    writeFileSync(path, source);
  }
  try {
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    return spawnSync(process.execPath, [runner, ...args], { cwd, env, encoding: 'utf8' });
  } finally { rmSync(cwd, { recursive: true, force: true }); }
}
const passing = `import test from 'node:test'; import assert from 'node:assert/strict'; test('fixture executed', () => assert.equal(1, 1));`;

test('shared runner exists', () => assert.ok(existsSync(runner), 'Missing recursive test runner'));
test('runner discovers nested TypeScript and JavaScript and excludes helpers', () => {
  const result = fixture({
    'tests/auth/nested/typed.test.ts': `const value: number = 1; ${passing}`,
    'tests/metrics/plain.test.mjs': passing,
    'tests/helpers/never.test.ts': 'throw new Error("helpers are not test suites");',
    'tests/auth/fixture.ts': 'throw new Error("fixture is not a test");',
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /tests 2/);
});
test('runner propagates failing test exit status', () => {
  const result = fixture({ 'tests/auth/fail.test.ts': passing.replace('equal(1, 1)', 'equal(1, 2)') });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout, /fail 1/);
});
test('runner fails on an empty or missing test selection', () => {
  const empty = fixture({});
  assert.equal(empty.status, 1);
  assert.match(empty.stderr, /No test files/);
  const missing = fixture({ 'tests/auth/pass.test.ts': passing }, ['tests/missing']);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /does not exist/);
});
test('runner accepts stream directories and explicit test files', () => {
  const files = { 'tests/auth/pass.test.ts': passing, 'tests/metrics/fail.test.ts': 'throw new Error("not selected");' };
  for (const selection of ['tests/auth', 'tests/auth/pass.test.ts']) {
    const result = fixture(files, [selection]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /tests 1/);
  }
});
